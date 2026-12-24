import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { McpAppBridge, type MessageEventLike } from './bridge.js';
import {
  cloneJsonValue,
  mergeHostContext,
  parseHostContext,
  parseInitializeResult,
  parseJsonRpcMessage,
} from './protocol.js';
import { MCP_APPS_PROTOCOL_VERSION } from './types.js';

/**
 * U-100: every host fixture must prove `hostContext.styles.variables`
 * survives both the `ui/initialize` result and a `ui/notifications/host-context-changed`
 * notification, and that `McpAppBridge` — the thing the surface-shell adapter actually
 * reads from — exposes the merged, current values afterward. Manifest-driven over the
 * three checked-in fixtures so a fourth host fixture is covered automatically.
 */
const FIXTURE_MANIFEST = [
  { name: 'claude-desktop', file: 'claude-desktop-host-context.json' },
  { name: 'openai', file: 'openai-host-context.json' },
  { name: 'installer', file: 'installer-host-context.json' },
] as const;

type Fixture = {
  readonly initializeResult: { readonly result: unknown };
  readonly hostContextChanged: { readonly params: unknown };
};

function readFixture(file: string): Fixture {
  return JSON.parse(
    readFileSync(join(import.meta.dirname, '../../../fixtures/mcp-apps', file), 'utf8'),
  ) as Fixture;
}

const ADAPTER_CSS = readFileSync(
  join(import.meta.dirname, '../../tokens/src/adapters/mcp-apps.css'),
  'utf8',
);

const STANDARDIZED_KEYS = new Set<string>(
  (
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../../fixtures/mcp-apps/style-variable-keys.json'),
        'utf8',
      ),
    ) as { mcpUiStyleVariableKeys: readonly string[] }
  ).mcpUiStyleVariableKeys,
);

/** Host style-variable names read by the adapter (its `var(--x, ...)` left-hand names). */
const ADAPTER_HOST_NAMES = new Set(
  [...ADAPTER_CSS.matchAll(/var\((--[a-z0-9-]+)/g)]
    .map((m) => m[1]!)
    .filter((name) => !name.startsWith('--aui-')),
);

/** The same reason for several names, `--<prefix>-<step>`. */
function each(prefix: string, steps: string, reason: string): Record<string, string> {
  return Object.fromEntries(steps.split(' ').map((step) => [`--${prefix}-${step}`, reason]));
}

/**
 * Fixture-provided variable names that are deliberately NOT mapped by the adapter,
 * with the one-line reason each is fine to skip. Anything else the fixtures send
 * that the adapter doesn't map fails the coverage test below.
 */
const KEEP_LIST: Readonly<Record<string, string>> = {
  // The installer sends its own already-aui-shaped variable as a demonstration
  // fixture value; it is not a standardized McpUiStyleVariableKey and there is
  // nothing for the adapter to map it onto (--aui-* tokens are the adapter's
  // OUTPUT namespace, not a name it reads from a host).
  '--aui-surface': 'installer fixture demo value outside the standardized host key set; not host-mappable',
  ...each('color-background', 'inverse ghost warning disabled', 'no token is painted on this ground'),
  ...each('color-text', 'inverse disabled ghost', 'words on a fill use the palette pair, and a disabled part uses --aui-opacity-disabled'),
  ...each('color-border', 'inverse ghost info danger success disabled', 'a status border is painted in the status text color'),
  ...each('color-ring', 'secondary inverse info danger success warning', 'the contract has one focus ring'),
  '--font-weight-bold': 'the contract has three weights, and its strongest is the host semibold',
  ...each('font-heading', 'xs-size sm-size md-size lg-size', 'no larger than the text ladder, which has already mapped these sizes'),
  ...each('font-text', 'xs-line-height sm-line-height md-line-height lg-line-height', 'line height follows --aui-leading-*'),
  ...each('font-heading', 'xs-line-height sm-line-height md-line-height lg-line-height xl-line-height 2xl-line-height 3xl-line-height', 'line height follows --aui-leading-*'),
  ...each('border-radius', 'xs xl full', 'the smallest and the round corner keep the contract shape'),
  '--shadow-hairline': '--aui-shadow-xs keeps the contract value',
};

type Handler = (event: MessageEventLike) => void;

/** Minimal postMessage harness so the test proves the bridge, not just the protocol parser. */
function bridgeHarness() {
  const listeners = new Set<Handler>();
  const sent: Array<Record<string, unknown>> = [];
  const target = { postMessage: (message: unknown) => void sent.push(message as Record<string, unknown>) };
  const source = {
    addEventListener: (_type: 'message', listener: Handler) => void listeners.add(listener),
    removeEventListener: (_type: 'message', listener: Handler) => void listeners.delete(listener),
  };
  const bridge = new McpAppBridge({
    target,
    source,
    appInfo: { name: 'host-style-variables-test', version: '1.0.0' },
  });
  const deliver = (data: unknown) => listeners.forEach((listener) => listener({
    data,
    source: target,
    origin: 'https://host.example',
  }));
  return { bridge, sent, deliver };
}

describe.each(FIXTURE_MANIFEST)('U-100 host style variables: $name', ({ name, file }) => {
  const fixture = readFixture(file);

  it('styles.variables survives parsing of the initialize result', () => {
    const envelope = parseJsonRpcMessage(cloneJsonValue(fixture.initializeResult as never));
    if (!envelope || envelope.kind !== 'success') {
      throw new Error(`${name} fixture must contain a JSON-RPC initialize result.`);
    }
    const initialized = parseInitializeResult(envelope.result);
    const variables = initialized.hostContext?.styles?.variables;
    expect(variables, `${name} initializeResult.hostContext.styles.variables`).toBeDefined();
    expect(Object.keys(variables!).length).toBeGreaterThan(0);
  });

  it('styles.variables (or its deliberate absence) survives parsing of the host-context-changed notification', () => {
    const envelope = parseJsonRpcMessage(cloneJsonValue(fixture.hostContextChanged as never));
    if (!envelope || envelope.kind !== 'notification') {
      throw new Error(`${name} fixture must contain a JSON-RPC host-context notification.`);
    }
    expect(envelope.method).toBe('ui/notifications/host-context-changed');
    // Must not throw — a malformed variables map would make parseHostContext reject
    // the whole notification, not merely drop the styles field.
    expect(() => parseHostContext(envelope.params, true)).not.toThrow();
  });

  it('the bridge exposes the merged current styles.variables after the notification', async () => {
    const h = bridgeHarness();
    const connected = h.bridge.connect();
    const initEnvelope = parseJsonRpcMessage(cloneJsonValue(fixture.initializeResult as never));
    if (!initEnvelope || initEnvelope.kind !== 'success') throw new Error('bad fixture');
    const requestId = (h.sent.at(-1) as { id: number }).id;
    h.deliver({ jsonrpc: '2.0', id: requestId, result: initEnvelope.result });
    await connected;

    const initializedVariables = h.bridge.hostContext?.styles?.variables;
    expect(initializedVariables, `${name} bridge.hostContext after connect`).toBeDefined();
    expect(Object.keys(initializedVariables!).length).toBeGreaterThan(0);

    const changedEnvelope = parseJsonRpcMessage(cloneJsonValue(fixture.hostContextChanged as never));
    if (!changedEnvelope || changedEnvelope.kind !== 'notification') throw new Error('bad fixture');
    h.deliver({
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: changedEnvelope.params,
    });

    // None of the three fixtures patch styles.variables in their
    // host-context-changed notification, so the merge (a top-level replace per
    // field, per docs/mcp-apps/host-context.md) must leave the initialized
    // variables in place rather than dropping them.
    expect(h.bridge.hostContext?.styles?.variables).toEqual(initializedVariables);

    // Prove the override path too — a host CAN replace styles.variables wholesale
    // in a later notification, using this fixture's own variable names so the
    // check stays anchored to something a real host of this shape actually sends.
    const [firstKey] = Object.keys(initializedVariables!);
    const replacement = { [firstKey!]: 'REPLACED-FOR-TEST' };
    h.deliver({
      jsonrpc: '2.0',
      method: 'ui/notifications/host-context-changed',
      params: { styles: { variables: replacement } },
    });
    expect(h.bridge.hostContext?.styles?.variables).toEqual(replacement);
  });

  it('every variable name the fixture provides is mapped by the adapter or explicitly kept', () => {
    const envelope = parseJsonRpcMessage(cloneJsonValue(fixture.initializeResult as never));
    if (!envelope || envelope.kind !== 'success') throw new Error('bad fixture');
    const initialized = parseInitializeResult(envelope.result);
    const variableNames = Object.keys(initialized.hostContext?.styles?.variables ?? {});
    expect(variableNames.length).toBeGreaterThan(0);
    const unmapped = variableNames.filter(
      (varName) => !ADAPTER_HOST_NAMES.has(varName) && !(varName in KEEP_LIST),
    );
    expect(
      unmapped,
      `${name} sends variables the adapter does not map and that have no KEEP_LIST reason: ${unmapped.join(', ')}`,
    ).toEqual([]);
  });
});

describe('U-100 adapter <-> fixture cross-check', () => {
  it('every KEEP_LIST entry is actually sent by at least one fixture (no stale reasons)', () => {
    const allFixtureVariables = new Set<string>();
    for (const { file } of FIXTURE_MANIFEST) {
      const fixture = readFixture(file);
      const envelope = parseJsonRpcMessage(cloneJsonValue(fixture.initializeResult as never));
      if (!envelope || envelope.kind !== 'success') continue;
      const initialized = parseInitializeResult(envelope.result);
      for (const key of Object.keys(initialized.hostContext?.styles?.variables ?? {})) {
        allFixtureVariables.add(key);
      }
    }
    const staleKeepListEntries = Object.keys(KEEP_LIST).filter((key) => !allFixtureVariables.has(key));
    expect(staleKeepListEntries, `KEEP_LIST reasons no fixture needs: ${staleKeepListEntries.join(', ')}`).toEqual([]);
  });

  it('no adapter mapping reads a host variable no fixture provides unless it is spec-named', () => {
    const allFixtureVariables = new Set<string>();
    for (const { file } of FIXTURE_MANIFEST) {
      const fixture = readFixture(file);
      const envelope = parseJsonRpcMessage(cloneJsonValue(fixture.initializeResult as never));
      if (!envelope || envelope.kind !== 'success') continue;
      const initialized = parseInitializeResult(envelope.result);
      for (const key of Object.keys(initialized.hostContext?.styles?.variables ?? {})) {
        allFixtureVariables.add(key);
      }
    }
    const undocumented = [...ADAPTER_HOST_NAMES].filter(
      (adapterName) => !allFixtureVariables.has(adapterName) && !STANDARDIZED_KEYS.has(adapterName),
    );
    expect(
      undocumented,
      `adapter reads host variables no fixture provides and that are not in the spec-named set: ${undocumented.join(', ')}`,
    ).toEqual([]);
  });

  it('MCP_APPS_PROTOCOL_VERSION matches every fixture initializeResult', () => {
    for (const { file } of FIXTURE_MANIFEST) {
      const fixture = readFixture(file);
      const result = (fixture.initializeResult as { result: { protocolVersion: string } }).result;
      expect(result.protocolVersion).toBe(MCP_APPS_PROTOCOL_VERSION);
    }
  });
});
