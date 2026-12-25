import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cloneJsonValue,
  mergeHostContext,
  parseHostContext,
  parseInitializeResult,
  parseJsonRpcMessage,
} from './protocol.js';

type ClaudeDesktopHostContextFixture = {
  readonly $comment: string;
  readonly initializeResult: {
    readonly result: { readonly hostContext: { readonly styles: { readonly variables: Readonly<Record<string, string>> } } };
  };
  readonly hostContextChanged: unknown;
};

function fixture(): ClaudeDesktopHostContextFixture {
  return JSON.parse(
    readFileSync(
      join(import.meta.dirname, '../../../fixtures/mcp-apps/claude-desktop-host-context.json'),
      'utf8',
    ),
  ) as ClaudeDesktopHostContextFixture;
}

describe('claude-desktop host-context fixture', () => {
  it('documents where it was recorded and what is authored', () => {
    expect(fixture().$comment).toMatch(/^Recorded from Claude .+ on \d{4}-\d{2}-\d{2}/);
    expect(fixture().$comment).toMatch(/hostContextChanged is authored, not recorded/);
  });

  it('accepts the claude-desktop handshake with standardized style variables and full host context', () => {
    const contract = fixture();
    const initializeEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.initializeResult));
    if (!initializeEnvelope || initializeEnvelope.kind !== 'success') {
      throw new Error('The claude-desktop fixture must contain a JSON-RPC initialize result.');
    }
    const initialized = parseInitializeResult(initializeEnvelope.result);

    expect(initialized.hostInfo).toEqual({ name: 'Claude', version: '1.0.0' });
    expect(initialized.hostCapabilities).toMatchObject({
      openLinks: {},
      serverTools: {},
      serverResources: {},
      logging: {},
      message: { text: {} },
      updateModelContext: { text: {}, structuredContent: {} },
    });
    const sent = contract.initializeResult.result.hostContext;
    expect(Object.keys(sent.styles.variables)).toHaveLength(76);
    expect(initialized.hostContext).toEqual(sent);

    const changedEnvelope = parseJsonRpcMessage(cloneJsonValue(contract.hostContextChanged));
    if (!changedEnvelope || changedEnvelope.kind !== 'notification') {
      throw new Error('The claude-desktop fixture must contain a JSON-RPC host-context notification.');
    }
    expect(changedEnvelope.method).toBe('ui/notifications/host-context-changed');
    const changed = parseHostContext(changedEnvelope.params, true);
    expect(mergeHostContext(initialized.hostContext, changed!)).toMatchObject({
      displayMode: 'fullscreen',
      locale: 'en-GB',
      theme: 'dark',
      platform: 'desktop',
    });
  });
});
