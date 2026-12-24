import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { collectFiles, REPO_ROOT } from './source-scan.js';
import { findProtocolLeaks, PROTOCOL_TOKENS, isAllowedPath } from './protocol-isolation.js';

describe('protocol isolation guard (P1)', () => {
  it('names the vocabulary it polices', () => {
    expect(PROTOCOL_TOKENS).toContain('ui/notifications/');
    expect(PROTOCOL_TOKENS).toContain('_meta.ui');
    expect(PROTOCOL_TOKENS).toContain('updateComponents');
    expect(PROTOCOL_TOKENS).toContain('TOOL_CALL_START');
  });

  it('also names the deprecated/compat forms (fix round 1)', () => {
    expect(PROTOCOL_TOKENS).toContain('surfaceUpdate');
    expect(PROTOCOL_TOKENS).toContain('beginRendering');
    expect(PROTOCOL_TOKENS).toContain('THINKING_');
    expect(PROTOCOL_TOKENS).toContain('openai/outputTemplate');
    expect(PROTOCOL_TOKENS).toContain('ui/resourceUri');
    // Deliberately excluded — see the exclusion comment in protocol-isolation.ts.
    expect(PROTOCOL_TOKENS).not.toContain('dataModelUpdate');
  });

  it('no component or package file outside its permitted site mentions protocol vocabulary', () => {
    // Derived, not hardcoded: a future `packages/<new>` is scanned automatically,
    // instead of silently going unpoliced the way this branch found `a2ui` had
    // (see the review finding this replaced -- listing directories by name is
    // exactly the defect P1 exists to prevent, one package deferred).
    const packages = readdirSync(join(REPO_ROOT, 'packages'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    expect(packages.length).toBeGreaterThan(0);
    const files = packages.flatMap((pkg) => collectFiles(`packages/${pkg}/src`, ['.ts', '.css']));
    expect(files.length).toBeGreaterThan(0);
    const leaks = findProtocolLeaks(files, (p) => readFileSync(p, 'utf8'));
    expect(leaks, `protocol vocabulary outside its permitted site:\n${leaks.join('\n')}`).toEqual([]);
  });

  it.each([
    ['packages/core/src/components/data-grid/data-grid.ts', "send('ui/open-link')", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "_meta.ui.resourceUri", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "case 'TOOL_CALL_START':", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "updateComponents(next)", true],
    ['packages/core/src/components/surface-shell/host-bridge.ts', "send('ui/open-link')", false],
    ['packages/core/src/components/surface-shell/host-protocol.ts', "'ui/notifications/tool-result'", false],
    ['packages/core/src/components/data-grid/data-grid.ts', "const rows = props.rows;", false],
    // Deprecated/compat forms — the vocabulary a model or a developer is most
    // likely to reproduce, per the spec's anti-guidance appendix (fix round 1).
    ['packages/core/src/components/data-grid/data-grid.ts', "host.postMessage({ type: 'surfaceUpdate', payload })", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "case 'THINKING_START':", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "'_meta[\"ui/resourceUri\"]'", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "'openai/outputTemplate'", true],
    ['packages/core/src/components/data-grid/data-grid.ts', "case 'beginRendering':", true],
    ['packages/core/src/components/surface-shell/host-protocol.ts', "case 'THINKING_START':", false],
    // Deliberately excluded token — dataModelUpdate reads as an organic name
    // for a component's own internal data-model event, not just A2UI's v0.8
    // form, so it must NOT trip the guard even outside surface-shell/.
    ['packages/core/src/components/data-grid/data-grid.ts', "this.dispatchEvent(new CustomEvent('dataModelUpdate'))", false],
  ])('%s containing %j leaks=%s', (file, contents, isLeak) => {
    const leaks = findProtocolLeaks([file], () => contents);
    expect(leaks.length > 0).toBe(isLeak);
  });
});

describe('protocol isolation guard — adapter package boundaries (P1)', () => {
  it.each([
    ['packages/a2ui/src/catalog.ts', true],
    ['packages/a2ui/src/runtime.ts', true],
    ['packages/ag-ui/src/reducer.ts', true],
    ['packages/mcp-apps/src/bridge.ts', true],
    ['packages/core/src/components/surface-shell/host-bridge.ts', true],
    // U-042: the catalog MCP server is a named adapter site inside core.
    ['packages/core/src/mcp-server/server.ts', true],
    ['packages/core/src/mcp-server/resources.ts', true],
    // The prefix covers a subdirectory the server may grow, not just its root.
    ['packages/core/src/mcp-server/resources/catalog.ts', true],
    ['packages/sdk/src/a2ui.ts', true],
    ['packages/sdk/src/surface.ts', false],
    ['packages/studio/src/server/cookbook.ts', true],
    ['packages/studio/src/draft/operations.ts', false],
    ['packages/studio/src/app/builder.ts', false],
    ['packages/core/src/components/data-grid/data-grid.ts', false],
  ])('%s is allowed: %s', (path, allowed) => {
    expect(isAllowedPath(path)).toBe(allowed);
  });

  it('does not extend the MCP server exemption to a component that borrows the name', () => {
    // The exemption is a path, not a word: a component directory that happens
    // to be called mcp-server stays policed.
    expect(isAllowedPath('packages/core/src/components/mcp-server/mcp-server.ts')).toBe(false);
    expect(isAllowedPath('packages/a2ui/src/mcp-server-adapter.ts')).toBe(true);
  });

  it('still flags the catalog compatibility key outside an adapter site', () => {
    // The planted violation the mcp-server exemption is measured against:
    // the exact literal that server reads (`catalogId`) is a leak anywhere a
    // component could put it.
    const leaks = findProtocolLeaks(
      ['packages/core/src/components/data-grid/data-grid.ts'],
      () => 'const id = catalog.catalogId;',
    );
    expect(leaks).toHaveLength(1);
    expect(leaks[0]).toContain('catalogId');
  });

  it('treats Windows separators the same as POSIX', () => {
    expect(isAllowedPath('packages\\a2ui\\src\\catalog.ts')).toBe(true);
    expect(isAllowedPath('packages\\ag-ui\\src\\protocol.ts')).toBe(true);
  });

  it('anchors adapter exemptions to named packages, not any matching nested folder', () => {
    expect(isAllowedPath('packages/core/src/components/ag-ui/protocol.ts')).toBe(false);
    expect(isAllowedPath('packages/core/src/components/surface-shell/host-bridge.ts')).toBe(true);
  });

  it('flags protocol vocabulary outside adapter packages', () => {
    const leaks = findProtocolLeaks(['packages/core/src/components/data-grid/data-grid.ts'], () => 'updateComponents(next)');
    expect(leaks).toHaveLength(1);
    expect(leaks[0]).toContain('updateComponents');
  });

  it('permits that same vocabulary inside the A2UI adapter', () => {
    const leaks = findProtocolLeaks(['packages/a2ui/src/runtime.ts'], () => 'updateComponents(next)');
    expect(leaks).toEqual([]);
  });

  it('scans the real A2UI package, not just strings', () => {
    const files = collectFiles('packages/a2ui/src', ['.ts']);
    // Non-vacuity: a guard that scans an empty list passes forever. This repo
    // shipped exactly that — manifest guards that could never see a component
    // because nothing imported one.
    expect(files.length).toBeGreaterThan(0);
    expect(findProtocolLeaks(files, (p) => readFileSync(p, 'utf8'))).toEqual([]);
  });
});
