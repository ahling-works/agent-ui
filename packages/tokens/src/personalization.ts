import {
  deriveAccentTextColorForBrandSurfaces,
  deriveOnColor,
  relativeLuminance,
} from './contrast.js';
import type { AuiToken } from './contract.js';

/**
 * Personalization is constrained to declared axes, never raw CSS — safe like
 * data, expressive like code. A person picks a value on an axis; the library
 * derives every dependent token, which is why no preference can produce an
 * unreadable or broken surface.
 */

export const STYLE_AXES = [
  'theme',
  'accent',
  'density',
  'textScale',
  'motion',
  'fontFamily',
  'radius',
  'colorblind',
] as const;

export type StyleAxis = (typeof STYLE_AXES)[number];

export type FontFamilyPreference = 'system' | 'humanist' | 'geometric' | 'serif' | 'mono';
export type RadiusPreference = 'none' | 'small' | 'default' | 'large' | 'pill';

export type UserPreferences = {
  theme?: 'light' | 'dark' | 'truedark' | 'system';
  accent?: string;
  density?: 'compact' | 'comfortable' | 'spacious';
  textScale?: number;
  motion?: 'full' | 'reduced' | 'none';
  fontFamily?: FontFamilyPreference;
  radius?: RadiusPreference;
  colorblind?: boolean;
};

export type TenantPolicy = { readonly locked: readonly StyleAxis[] };

const DENSITY_SCALE: Record<NonNullable<UserPreferences['density']>, string> = {
  compact: '0.85',
  comfortable: '1',
  spacious: '1.2',
};

const TEXT_SCALE_MIN = 0.85;
const TEXT_SCALE_MAX = 1.6;

// Named system stacks, not free text: each ends in a generic family so an
// unmapped host degrades to a real font rather than nothing, and none fetches
// a remote face, so the widget's font-src-less CSP is untouched by a choice
// here. `system` matches root.css's own --aui-font-sans/-display default
// byte-for-byte, so choosing it is a no-op against an unmapped host.
const FONT_STACKS: Record<FontFamilyPreference, string> = {
  system: '"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif',
  humanist: '"Seravek", "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", "Source Sans Pro", sans-serif',
  geometric: '"Century Gothic", "Avenir Next", Poppins, "URW Gothic", Futura, sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", "URW Palladio L", Georgia, serif',
  mono: '"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace',
};

// The three radius rungs scaled together so a choice reads consistently
// across every component that uses sm/md/lg. `default` is omitted from
// toTokenOverrides entirely -- root.css's own defaults already apply, so an
// explicit "default" preference and no preference at all produce identical
// tokens. `pill` pushes every rung past any component's own dimension, which
// is the standard trick for a fully rounded corner regardless of size.
const RADIUS_SCALE: Partial<Record<RadiusPreference, { sm: string; md: string; lg: string }>> = {
  none: { sm: '0px', md: '0px', lg: '0px' },
  small: { sm: '2px', md: '4px', lg: '8px' },
  large: { sm: '8px', md: '14px', lg: '22px' },
  pill: { sm: '999px', md: '999px', lg: '999px' },
};

// A single colour cannot meet AA against a light and a dark surface at once.
// `light-dark()` selects the corresponding derived value after root.css sets
// color-scheme from the surface's data-theme. Each set includes the base and
// raised grounds a component can actually paint behind accent text.
//
// These are ENUMERATED FROM root.css, not guessed, and they moved when the
// three themes took the ratified installer palettes: a derivation proved
// against a ground nothing renders proves nothing, and every ground a theme
// does render but this list omits ships unmeasured. Both halves of that
// happened here — #f7f9fc and #070d16 are no longer painted by any theme,
// and the four canvas/OLED grounds below were not on the list at all.
//
// LIGHT is [data-theme='light']'s base + raised. DARK is the union of the
// base rule (the untagged default), [data-theme='dark'] and
// [data-theme='truedark'] — a union rather than a per-theme derivation
// because one accent token has to survive every dark ground a host may hand
// the same subtree.
const LIGHT_SURFACES = ['#faf6ef', '#ffffff'];
const DARK_SURFACES = ['#060b14', '#0b1521', '#14181f', '#1a202a', '#000000', '#141414'];
const BRAND_FORWARD_ACCENT_WEIGHT = 0.12;

/** Drops any axis the tenant has locked. Binds the agent exactly as it binds the user. */
export function resolvePreferences(
  user: UserPreferences,
  policy: TenantPolicy,
): UserPreferences {
  const out: UserPreferences = { ...user };
  for (const axis of policy.locked) {
    delete out[axis];
  }
  return out;
}

export function toTokenOverrides(
  prefs: UserPreferences,
): Partial<Record<AuiToken, string>> {
  const overrides: Partial<Record<AuiToken, string>> = {};

  if (prefs.accent) {
    // Throws on malformed input rather than emitting a broken token.
    relativeLuminance(prefs.accent);
    overrides['--aui-color-primary'] = prefs.accent;
    overrides['--aui-color-on-primary'] = deriveOnColor(prefs.accent);
    const safeAccent =
      `light-dark(${deriveAccentTextColorForBrandSurfaces(prefs.accent, LIGHT_SURFACES, BRAND_FORWARD_ACCENT_WEIGHT)}, ` +
      `${deriveAccentTextColorForBrandSurfaces(prefs.accent, DARK_SURFACES, BRAND_FORWARD_ACCENT_WEIGHT)})`;
    overrides['--aui-color-primary-text'] = safeAccent;
    // A raw tenant accent can be nearly indistinguishable from the adjacent
    // page or brand-forward surface. The focus indicator uses the same
    // theme-aware, rendered-ground derivation as accent text so every chosen
    // accent remains visible without trusting a colour pair from the caller.
    overrides['--aui-focus-ring'] = safeAccent;
  }

  if (prefs.density) {
    overrides['--aui-density'] = DENSITY_SCALE[prefs.density];
  }

  if (prefs.textScale !== undefined) {
    const clamped = Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, prefs.textScale));
    overrides['--aui-text-scale'] = String(clamped);
  }

  if (prefs.motion === 'none') {
    overrides['--aui-dur-instant'] = '0ms';
    overrides['--aui-dur-fast'] = '0ms';
    overrides['--aui-dur-base'] = '0ms';
    overrides['--aui-dur-slow'] = '0ms';
    overrides['--aui-dur-scene'] = '0ms';
  } else if (prefs.motion === 'reduced') {
    overrides['--aui-dur-base'] = '80ms';
    overrides['--aui-dur-slow'] = '120ms';
    overrides['--aui-dur-scene'] = '120ms';
  }

  if (prefs.fontFamily) {
    // A named system stack, not free text: the caller cannot smuggle CSS
    // through this axis because there is no string to parse, only a closed
    // set of literal stacks declared above. Throws like a malformed accent
    // rather than emitting a broken token.
    const stack = FONT_STACKS[prefs.fontFamily];
    if (!stack) {
      throw new Error(
        `Font family "${prefs.fontFamily}" is not a recognized stack. Use one of: ${Object.keys(FONT_STACKS).join(', ')}.`,
      );
    }
    // --aui-font-display stays byte-identical to --aui-font-sans, as
    // required by the comment at root.css's --aui-font-display default and
    // contract.ts: the two are the same token pair until a host maps display
    // separately, and a personalization choice must not fork them.
    overrides['--aui-font-sans'] = stack;
    overrides['--aui-font-display'] = stack;
  }

  if (prefs.radius) {
    const rungs = RADIUS_SCALE[prefs.radius];
    if (prefs.radius !== 'default' && !rungs) {
      throw new Error(
        `Radius "${prefs.radius}" is not a recognized value. Use one of: none, small, default, large, pill.`,
      );
    }
    if (rungs) {
      overrides['--aui-radius-sm'] = rungs.sm;
      overrides['--aui-radius-md'] = rungs.md;
      overrides['--aui-radius-lg'] = rungs.lg;
    }
  }

  return overrides;
}
