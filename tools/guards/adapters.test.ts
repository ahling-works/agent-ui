import { describe, it, expect } from 'vitest';
import { AUI_TOKENS, TOKEN_DEFAULTS } from '@ahling_dev/agent-ui-tokens';
import { readHostOrder } from '../../packages/core/src/components/surface-shell/embedded/host-order.js';
import { readText, findCssDeclarations, unwrapCssLayers } from './source-scan.js';

const adapters = {
  'mcp-apps': readText('packages/tokens/src/adapters/mcp-apps.css'),
  a2ui: readText('packages/tokens/src/adapters/a2ui.css'),
};

// Unwrapped: `findThemeToken` below scans a theme block to its `\n}`, and the
// `@layer aui.tokens` wrapper's own closing brace is the file's last one.
const tokenContractCss = unwrapCssLayers(readText('packages/tokens/src/root.css'));

function findThemeToken(theme: string, token: string): string {
  const rules = tokenContractCss.matchAll(
    new RegExp(`\\[data-theme='${theme}'\\]\\s*\\{([\\s\\S]*?)\\n\\}`, 'g'),
  );
  for (const rule of rules) {
    const value = rule[1]?.match(new RegExp(`${token}\\s*:\\s*([^;]+);`))?.[1]?.trim();
    if (value) return value;
  }
  throw new Error(`Missing ${token} in the ${theme} token contract.`);
}

const lightThemePrimary = findThemeToken('light', '--aui-color-primary');
const darkThemePrimary = findThemeToken('dark', '--aui-color-primary');
const COLOR = /#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi;

/**
 * What an adapter falls back to when the host leaves a variable out. A host
 * that is showing its light theme needs the light theme's colour there: the
 * contract default is the dark one, and its amber measures 1.8:1 on white.
 */
export function themedFallback(dark: string, light: string | undefined): string {
  const lightColors = light?.match(COLOR) ?? [];
  const darkColors = dark.match(COLOR) ?? [];
  if (dark.includes('light-dark(') || lightColors.length !== darkColors.length) return dark;
  let index = 0;
  return dark.replace(COLOR, (color) => {
    const lightColor = lightColors[index++]!;
    return lightColor === color ? color : `light-dark(${lightColor}, ${color})`;
  });
}

function lightThemeToken(token: string): string | undefined {
  try {
    return findThemeToken('light', token);
  } catch {
    return undefined;
  }
}

const themeDefaults = Object.fromEntries(
  Object.entries(TOKEN_DEFAULTS).map(([token, value]) => [token, themedFallback(value, lightThemeToken(token))]),
);
const a2uiThemeDefaults = {
  ...themeDefaults,
  '--aui-color-primary': `light-dark(${lightThemePrimary}, ${darkThemePrimary})`,
};

const AUI_MAPPING = /--aui-[a-z0-9-]+\s*:\s*var\(([^)]*)\)/gi;

/** Every `--aui-x: var(...)` mapping in css, as full match strings. */
export function findAuiMappings(css: string): string[] {
  return [...css.matchAll(AUI_MAPPING)].map((m) => m[0]);
}

/**
 * Mappings whose var() has no fallback — i.e. no comma in its argument list — so a
 * host that omits the variable would leave the token undefined rather than degrading
 * to our own value. This is what the MCP Apps spec's "hosts may pass some colour
 * variables and not others" warning rules out.
 */
export function findMappingsWithoutFallback(css: string): string[] {
  return [...css.matchAll(AUI_MAPPING)].filter((m) => !m[1]!.includes(',')).map((m) => m[0]);
}

/** Declared custom-property names in css that are not part of the --aui-* contract. */
export function findForeignDeclarations(css: string, tokens: readonly string[] = AUI_TOKENS): string[] {
  const declared = [...findCssDeclarations(css)];
  return declared.filter((n) => !tokens.includes(n));
}

/** Our own value at the end of a chain of host variables: `var(--host-a, var(--host-b, ours))`. */
function lastFallback(fallback: string): string {
  const next = /^var\(--(?!aui-)[a-z0-9-]+\s*,([\s\S]*)\)$/i.exec(fallback)?.[1];
  return next === undefined ? fallback : lastFallback(next.trim());
}

const DIRECT_VAR_MAPPING = /(--aui-[a-z0-9-]+)\s*:\s*var\(/gi;

/**
 * Direct `--aui-x: var(--host-y, <fallback>)` mappings whose fallback drifts
 * from TOKEN_DEFAULTS — the bug class from fix round 1, where MCP Apps'
 * font-sans/font-mono fallbacks were truncated to their first family instead of
 * the full contract stack.
 *
 * Deliberately skips (does not flag) any token whose contract default itself
 * contains `var(` — --aui-space-4 and the fs-* tokens carry a personalization
 * multiplier (`calc(16px * var(--aui-density, 1))`), so the correct adapter
 * mapping wraps the host value in that same calc() rather than repeating the
 * contract string verbatim. Verifying that wrapper generically (which host var
 * it wraps, evaluating the calc structurally) would need real CSS parsing, not
 * a scan — exactly the fiddliness that produced this plan's three prior
 * false-positive guards, so it's left to review rather than automated here.
 *
 * Uses the same paren-depth walk as stripVarExpressions to isolate each var()'s
 * true fallback — a `[^)]*` regex truncates at a nested rgba()'s inner `)`.
 */
export function findFallbackDrift(
  css: string,
  defaults: Readonly<Record<string, string>> = TOKEN_DEFAULTS,
): string[] {
  const offenders: string[] = [];
  for (const m of css.matchAll(DIRECT_VAR_MAPPING)) {
    const name = m[1]!;
    const expected = defaults[name];
    if (expected === undefined || expected.includes('var(')) continue;

    let depth = 1;
    let i = m.index! + m[0].length;
    const start = i;
    for (; i < css.length && depth > 0; i++) {
      if (css[i] === '(') depth++;
      else if (css[i] === ')') depth--;
    }
    const args = css.slice(start, i - 1);
    const commaIdx = args.indexOf(',');
    if (commaIdx === -1) continue; // no-fallback case: findMappingsWithoutFallback's job

    const fallback = lastFallback(args.slice(commaIdx + 1).trim());
    if (fallback !== expected) {
      offenders.push(`${name}: fallback "${fallback}" !== contract "${expected}"`);
    }
  }
  return offenders;
}

const MULTIPLIER_VARS = ['--aui-density', '--aui-text-scale'] as const;

/**
 * Tokens whose TOKEN_DEFAULTS value is wrapped in a personalization multiplier
 * (`--aui-density` for the space scale, `--aui-text-scale` for the type
 * scale) must be mapped by an adapter with that same multiplier var still
 * present somewhere in the declared value — otherwise the axis silently stops
 * applying under that host, exactly the --aui-space-4 bug from fix round 1.
 *
 * Ten contract tokens carry a multiplier (fs-caption/body/title/display,
 * space-1..6); only space-4 is mapped by either adapter today, so the other
 * nine are latent until the next adapter maps one of them.
 *
 * This is a presence check only, deliberately: it confirms the multiplier var
 * is referenced somewhere in the declared value, not that it is *applied*
 * correctly. `--aui-space-2: calc(var(--host-x, 8px) + var(--aui-density,
 * 1));` — wrong operator, would not actually scale with density — still
 * passes, because `var(--aui-density` is present. Catching "forgot the
 * multiplier entirely" (the mistake that actually happened in fix round 1) is
 * the goal; verifying the arithmetic would need real parsing to state without
 * false positives, which is the trap that produced this plan's three prior
 * broken guards.
 */
export function findMissingMultiplier(
  css: string,
  defaults: Readonly<Record<string, string>> = TOKEN_DEFAULTS,
): string[] {
  const offenders: string[] = [];
  for (const name of findCssDeclarations(css)) {
    const expected = defaults[name];
    if (expected === undefined) continue;
    const declMatch = css.match(new RegExp(`${name}\\s*:\\s*([^;]+);`, 'i'));
    const value = declMatch?.[1] ?? '';
    for (const multiplier of MULTIPLIER_VARS) {
      if (expected.includes(`var(${multiplier}`) && !value.includes(`var(${multiplier}`)) {
        offenders.push(`${name}: mapped without var(${multiplier}, ...) — personalization axis silently disabled`);
      }
    }
  }
  return offenders;
}

describe('host adapters', () => {
  it.each(Object.entries(adapters))('%s declares only --aui-* names', (_name, css) => {
    const foreign = findForeignDeclarations(css);
    expect(foreign, `declares non-contract tokens: ${foreign.join(', ')}`).toEqual([]);
  });

  it.each(Object.entries(adapters))('%s maps inward with a fallback', (_name, css) => {
    // Every mapping must be --aui-x: var(--host-y, <fallback>) so a host that
    // omits a variable degrades to our value rather than to nothing.
    const mappings = findAuiMappings(css);
    expect(mappings.length).toBeGreaterThan(0);
    const offenders = findMappingsWithoutFallback(css);
    expect(offenders, `mapping without fallback: ${offenders.join(', ')}`).toEqual([]);
  });

  it('the MCP Apps adapter reads host style variables, not Agent UI Kit names', () => {
    expect(adapters['mcp-apps']).toContain('--color-background-primary');
    expect(adapters['mcp-apps']).toContain('--color-text-primary');
  });

  it('the MCP Apps adapter reads only standardized McpUiStyleVariableKey names', () => {
    // The spec's radius keys are --border-radius-sm|md|lg; the earlier
    // -small|-medium|-large spelling matched nothing a conformant host sends,
    // so host radius silently never applied.
    // Excludes --aui-* itself: --aui-text-scale/--aui-density appear
    // inside a personalization-multiplier var(...) (see findMissingMultiplier
    // above) and are our own contract tokens, not a host style variable.
    const hostNames = [...adapters['mcp-apps'].matchAll(/var\((--[a-z0-9-]+)/g)]
      .map((m) => m[1]!)
      .filter((name) => !name.startsWith('--aui-'));
    expect(hostNames).toContain('--border-radius-md');
    expect(hostNames).toContain('--shadow-md');
    expect(hostNames).toContain('--font-weight-semibold');
    // The standardized set itself lives in the fixture, copied verbatim from
    // the spec's Theming section, rather than a regex re-derivation of it —
    // a regex can drift from the spec (that's exactly what happened to the
    // earlier -small|-medium|-large radius spelling) without any test
    // noticing, because the regex and the drifted adapter would agree.
    const standardized = new Set<string>(
      (
        JSON.parse(readText('fixtures/mcp-apps/style-variable-keys.json')) as {
          mcpUiStyleVariableKeys: readonly string[];
        }
      ).mcpUiStyleVariableKeys,
    );
    const unknown = hostNames.filter((name) => !standardized.has(name));
    expect(unknown, `non-standard host variable names: ${unknown.join(', ')}`).toEqual([]);
  });

  it('the A2UI adapter reads the --a2ui-* namespace', () => {
    expect(adapters.a2ui).toContain('--a2ui-color-primary');
  });

  it('the A2UI primary fallback tracks the authoritative theme contract', () => {
    expect(findThemeToken('truedark', '--aui-color-primary')).toBe(darkThemePrimary);
    expect(adapters.a2ui).toContain(
      `--aui-color-primary: var(--a2ui-color-primary, ${a2uiThemeDefaults['--aui-color-primary']});`,
    );
  });

  it('the A2UI adapter never reuses raw primary as text or focus colour', () => {
    expect(adapters.a2ui).toMatch(/--aui-color-primary-text:\s*var\(--a2ui-color-primary-text,/);
    expect(adapters.a2ui).toMatch(/--aui-focus-ring:\s*var\(--a2ui-focus-ring,/);
    expect(adapters.a2ui).not.toMatch(
      /--aui-(?:color-primary-text|focus-ring):\s*var\(--a2ui-color-primary[,)]/,
    );
  });

  it('adapters are scoped to the themed element, not only :root', () => {
    for (const css of Object.values(adapters)) {
      expect(css).toMatch(/\[data-theme\]|\[data-host\]/);
    }
  });

  it.each(Object.entries(adapters))(
    '%s fallbacks match the token contract exactly (fix round 1)',
    (name, css) => {
      const offenders = findFallbackDrift(css, name === 'a2ui' ? a2uiThemeDefaults : themeDefaults);
      expect(offenders, `fallback drift from contract:\n${offenders.join('\n')}`).toEqual([]);
    },
  );

  it.each(Object.entries(adapters))(
    '%s preserves the density/text-scale multiplier on any token that carries one',
    (_name, css) => {
      const offenders = findMissingMultiplier(css);
      expect(offenders, `personalization axis dropped:\n${offenders.join('\n')}`).toEqual([]);
    },
  );
});

type HostVariables = Readonly<Record<string, string>>;

/** The comma that separates a function's two arguments, outside any inner parentheses. */
function splitArguments(text: string): readonly [string, string] {
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    if (text[index] === '(') depth++;
    else if (text[index] === ')') depth--;
    else if (text[index] === ',' && depth === 0) return [text.slice(0, index).trim(), text.slice(index + 1).trim()];
  }
  return [text.trim(), ''];
}

/** A mapping's value once a host has sent its variables, in one of its two themes. */
function underHost(value: string, variables: HostVariables, theme: 'light' | 'dark'): string {
  const call = /^(var|light-dark)\(([\s\S]*)\)$/.exec(value.trim());
  if (!call) return value.trim();
  const [first, second] = splitArguments(call[2]!);
  if (call[1] === 'light-dark') return theme === 'light' ? first : second;
  return underHost(variables[first] ?? second, variables, theme);
}

/** The declarations of one adapter rule, by the selector that opens it. */
function ruleFor(selector: string): string {
  const css = adapters['mcp-apps'];
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`The adapter has no rule for ${selector}.`);
  return css.slice(start, css.indexOf('\n}', start));
}

/** A token's mapping once the widget has marked which way round the host's scales run. */
function mappedValue(token: string, variables: HostVariables, theme: 'light' | 'dark'): string {
  const order = readHostOrder(variables, theme);
  const rules = [
    ...(order.surfaces ? [ruleFor(`[data-host='mcp-apps'][data-host-surfaces='${order.surfaces}']`)] : []),
    ...(order.lines ? [ruleFor(`[data-host='mcp-apps'][data-host-lines='${order.lines}']`)] : []),
    ruleFor("[data-host='mcp-apps'][data-theme]"),
  ];
  const pattern = new RegExp(`${token}\\s*:\\s*([^;]+);`);
  return rules.map((rule) => pattern.exec(rule)?.[1]).find((value) => value !== undefined)!;
}

function channels(color: string): readonly number[] {
  const hex = /^#([0-9a-f]{6})$/i.exec(color)?.[1];
  if (hex) return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return color.match(/[\d.]+/g)!.map(Number);
}

const hostVariables = (file: string): HostVariables =>
  (
    JSON.parse(readText(`fixtures/mcp-apps/${file}`)) as {
      initializeResult: { result: { hostContext: { styles: { variables: HostVariables } } } };
    }
  ).initializeResult.result.hostContext.styles.variables;

/** The three backgrounds and borders the MCP Apps repository's own example host sends. */
const referenceHost: HostVariables = {
  '--color-background-primary': 'light-dark(#ffffff, #1a1a1a)',
  '--color-background-secondary': 'light-dark(#f5f5f5, #2d2d2d)',
  '--color-background-tertiary': 'light-dark(#e5e5e5, #404040)',
  '--color-border-primary': 'light-dark(#e5e7eb, #404040)',
  '--color-border-secondary': 'light-dark(#d1d5db, #525252)',
  '--color-border-tertiary': 'light-dark(#f3f4f6, #374151)',
};

describe('the MCP Apps adapter under each host', () => {
  const claude = hostVariables('claude-desktop-host-context.json');
  const hosts: readonly (readonly [string, HostVariables])[] = [
    ['Claude', claude],
    ['the reference host', referenceHost],
    ['the ChatGPT fixture', hostVariables('openai-host-context.json')],
    ['a host that sends nothing', {}],
    ['a host with one background', { '--color-background-primary': 'light-dark(#ffffff, #000000)' }],
  ];

  it.each(hosts)('lifts a card off the page in the dark: %s', (_name, variables) => {
    const red = (token: string) => channels(underHost(mappedValue(token, variables, 'dark'), variables, 'dark'))[0]!;
    expect(red('--aui-surface-raised')).toBeGreaterThan(red('--aui-surface-base'));
    expect(red('--aui-surface-sunken')).toBeLessThan(red('--aui-surface-raised'));
  });

  it.each(['light', 'dark'] as const)("puts Claude's lines in order: %s", (theme) => {
    const alpha = (token: string) => channels(underHost(mappedValue(token, claude, theme), claude, theme))[3]!;
    expect(alpha('--aui-line-subtle')).toBe(0.15);
    expect(alpha('--aui-line-strong')).toBe(0.4);
  });

  it('keeps the type scale in order, up to the headline number', () => {
    const pixels = ['caption', 'body', 'title', 'title-lg', 'heading', 'display'].map((rung) => {
      const value = mappedValue(`--aui-fs-${rung}`, claude, 'dark');
      const host = Number.parseFloat(claude[/var\((--font-[a-z0-9-]+),/.exec(value)![1]!]!);
      const cap = /^calc\(min\(var\([^)]*\), ([\d.]+)rem\)/.exec(value)?.[1];
      return cap === undefined ? host : Math.min(host, Number(cap) * 16);
    });
    expect(pixels).toEqual([14, 15, 18.75, 22.5, 26.25, 33.75]);
  });
});

// String-input cases prove the two guard checks above actually discriminate, not just
// that our two real adapters happen to pass. No fixture files: `rm` is deny-listed in
// this environment and earlier scratch files already can't be cleaned up. Both
// describe blocks below call the same exported functions the file-based assertions
// call — a discrimination case that re-implements the check inline proves nothing
// about the guard, which is what went wrong earlier in this plan.
describe('findMappingsWithoutFallback (string inputs)', () => {
  it.each([
    ['a mapping with a literal colour fallback', "[data-host='x']{--aui-text:var(--host-text, #f7f9fc);}"],
    ['a mapping with a literal length fallback', "[data-host='x']{--aui-radius-md:var(--host-radius, 8px);}"],
    [
      'a mapping whose fallback itself contains parens',
      "[data-host='x']{--aui-line-subtle:var(--host-border, rgba(255,255,255,.09));}",
    ],
  ])('reports no violation for %s', (_label, css) => {
    expect(findMappingsWithoutFallback(css)).toEqual([]);
  });

  it.each([
    ['a mapping with no fallback at all', "[data-host='x']{--aui-text:var(--host-text);}"],
    ['a mapping whose var() is empty', "[data-host='x']{--aui-surface-base:var();}"],
  ])('flags %s', (_label, css) => {
    expect(findMappingsWithoutFallback(css).length).toBeGreaterThan(0);
  });
});

describe('findForeignDeclarations (string inputs)', () => {
  it.each([
    ['a single contract token', "[data-host='x']{--aui-text:var(--host-text, #f7f9fc);}"],
    [
      'multiple contract tokens',
      "[data-host='x']{--aui-text:var(--host-text, #f7f9fc);--aui-radius-md:var(--host-radius, 8px);}",
    ],
  ])('reports no violation for %s', (_label, css) => {
    expect(findForeignDeclarations(css)).toEqual([]);
  });

  it.each([
    [
      'a stylesheet declaring a non-contract token',
      "[data-host='x']{--accent-cyan:var(--host-primary, #3dd6d0);}",
      ['--accent-cyan'],
    ],
    [
      'a contract token alongside a made-up one',
      "[data-host='x']{--aui-text:var(--host-text, #f7f9fc);--aui-glow:var(--host-glow, #fff);}",
      ['--aui-glow'],
    ],
  ])('flags %s', (_label, css, expected) => {
    expect(findForeignDeclarations(css)).toEqual(expected);
  });
});

describe('themedFallback (string inputs)', () => {
  it('pairs the light theme colour with the dark one', () => {
    expect(themedFallback('#f2b544', '#7d5800')).toBe('light-dark(#7d5800, #f2b544)');
  });

  it('pairs every colour of a shadow and keeps its lengths', () => {
    expect(themedFallback('0 1px rgba(0, 0, 0, 0.3), 0 4px #000', '0 1px rgba(9, 9, 9, 0.1), 0 4px #999')).toBe(
      '0 1px light-dark(rgba(9, 9, 9, 0.1), rgba(0, 0, 0, 0.3)), 0 4px light-dark(#999, #000)',
    );
  });

  it('leaves a value the light theme does not change, or that is already a pair', () => {
    expect(themedFallback('10px', undefined)).toBe('10px');
    expect(themedFallback('#fff', '#fff')).toBe('#fff');
    expect(themedFallback('light-dark(#111, #eee)', '#222')).toBe('light-dark(#111, #eee)');
  });
});

describe('findFallbackDrift (string inputs)', () => {
  const defaults = { '--aui-text': '#f7f9fc', '--aui-space-4': 'calc(16px * var(--aui-density, 1))' };

  it.each([
    ['a fallback that matches the contract exactly', "[data-host='x']{--aui-text:var(--host-text, #f7f9fc);}"],
    [
      'a fallback with internal whitespace differences trimmed away',
      "[data-host='x']{--aui-text:var(--host-text,   #f7f9fc  );}",
    ],
  ])('reports no violation for %s', (_label, css) => {
    expect(findFallbackDrift(css, defaults)).toEqual([]);
  });

  it('reports no violation for a token whose contract default is multiplier-carrying, even mapped wrong', () => {
    // Documents the deliberate blind spot: --aui-space-4's contract value contains
    // var(), so a direct (non-calc-wrapped) mapping is skipped rather than compared
    // string-for-string against "calc(16px * var(--aui-density, 1))".
    const css = "[data-host='x']{--aui-space-4:var(--host-spacing, 999px);}";
    expect(findFallbackDrift(css, defaults)).toEqual([]);
  });

  it('reads past a chain of host variables to our own value at its end', () => {
    const css = (last: string) => `[data-host='x']{--aui-text:var(--host-a, var(--host-b, ${last}));}`;
    expect(findFallbackDrift(css('#f7f9fc'), defaults)).toEqual([]);
    expect(findFallbackDrift(css('#000'), defaults)).toEqual(['--aui-text: fallback "#000" !== contract "#f7f9fc"']);
  });

  it('flags a fallback truncated to the first family of a font stack', () => {
    const fontDefaults = { '--aui-font-sans': 'system-ui, -apple-system, Segoe UI, sans-serif' };
    const css = "[data-host='x']{--aui-font-sans:var(--font-sans, system-ui);}";
    expect(findFallbackDrift(css, fontDefaults)).toEqual([
      '--aui-font-sans: fallback "system-ui" !== contract "system-ui, -apple-system, Segoe UI, sans-serif"',
    ]);
  });

  it('flags a fallback that drifts on a nested-paren (rgba) value', () => {
    const lineDefaults = { '--aui-line-subtle': 'rgba(255, 255, 255, 0.09)' };
    const css = "[data-host='x']{--aui-line-subtle:var(--host-border, rgba(0,0,0,.5));}";
    expect(findFallbackDrift(css, lineDefaults)).toEqual([
      '--aui-line-subtle: fallback "rgba(0,0,0,.5)" !== contract "rgba(255, 255, 255, 0.09)"',
    ]);
  });
});

describe('findMissingMultiplier (string inputs)', () => {
  const spaceDefaults = { '--aui-space-2': 'calc(8px * var(--aui-density, 1))' };
  const typeDefaults = {
    '--aui-fs-body': 'calc(1rem * var(--aui-text-scale, 1))',
  };
  const plainDefaults = { '--aui-text': '#f7f9fc' };

  it.each([
    [
      'a space token whose mapping still references --aui-density',
      "[data-host='x']{--aui-space-2: calc(var(--host-spacing-s, 8px) * var(--aui-density, 1));}",
      spaceDefaults,
    ],
    [
      'a type token whose mapping still references --aui-text-scale, multiplier first',
      "[data-host='x']{--aui-fs-body: calc(var(--aui-text-scale, 1) * var(--host-fs-body, 16px));}",
      typeDefaults,
    ],
    [
      'a plain (non-multiplier) token mapped with no multiplier — nothing to preserve',
      "[data-host='x']{--aui-text: var(--host-text, #f7f9fc);}",
      plainDefaults,
    ],
  ])('reports no violation for %s', (_label, css, defaults) => {
    expect(findMissingMultiplier(css, defaults)).toEqual([]);
  });

  it.each([
    [
      'a space token mapped with the host value only — the exact bug from fix round 1',
      "[data-host='x']{--aui-space-2: var(--host-spacing-s, 8px);}",
      spaceDefaults,
    ],
    [
      'a type token mapped with the host value only, dropping --aui-text-scale',
      "[data-host='x']{--aui-fs-body: var(--host-fs-body, 16px);}",
      typeDefaults,
    ],
  ])('flags %s', (_label, css, defaults) => {
    expect(findMissingMultiplier(css, defaults).length).toBeGreaterThan(0);
  });
});
