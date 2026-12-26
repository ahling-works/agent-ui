import { describe, expect, it } from 'vitest';
import {
  buildIframeAllow,
  buildMcpAppCsp,
  createMcpAppsClientCapabilities,
  createUiResource,
  createUiToolMetadata,
  getMcpAppsCapability,
  supportsMcpApps,
  validatePermissions,
  validateResourceCsp,
  validateUiUri,
  withUiToolMetadata,
} from './server.js';
import { MCP_APPS_EXTENSION_ID, MCP_APP_MIME_TYPE, ProtocolError } from './types.js';

describe('ui:// resource and tool metadata helpers', () => {
  it('creates matching discovery and resources/read records with stable MIME and metadata', () => {
    const created = createUiResource({
      uri: 'ui://aui/weather/dashboard',
      name: 'Weather dashboard',
      description: 'Interactive weather results',
      text: '<!doctype html><html><body>Weather</body></html>',
      csp: {
        connectDomains: ['https://api.example.test', 'wss://stream.example.test'],
        resourceDomains: ['https://cdn.example.test'],
      },
      permissions: { geolocation: {}, clipboardWrite: {} },
      domain: 'weather.claudemcpcontent.com',
      prefersBorder: true,
    });
    expect(created.resource).toEqual({
      uri: 'ui://aui/weather/dashboard',
      name: 'Weather dashboard',
      description: 'Interactive weather results',
      mimeType: MCP_APP_MIME_TYPE,
      _meta: {
        ui: {
          csp: {
            connectDomains: ['https://api.example.test', 'wss://stream.example.test'],
            resourceDomains: ['https://cdn.example.test'],
          },
          permissions: { geolocation: {}, clipboardWrite: {} },
          domain: 'weather.claudemcpcontent.com',
          prefersBorder: true,
        },
      },
    });
    expect(created.content).toMatchObject({
      uri: created.resource.uri,
      mimeType: MCP_APP_MIME_TYPE,
      text: expect.stringContaining('<html>'),
      _meta: created.resource._meta,
    });
  });

  it('requires a valid ui:// URI and exactly one HTML content representation', () => {
    expect(validateUiUri('ui://aui/card')).toBe('ui://aui/card');
    for (const uri of ['https://example.test/app', 'ui:///missing-host', 'ui://x/path?q=1', 'ui://x/path#fragment']) {
      expect(() => validateUiUri(uri)).toThrow(ProtocolError);
    }
    expect(() => createUiResource({
      uri: 'ui://aui/card', name: 'Card', text: '<html></html>', blob: 'PGh0bWw+',
    })).toThrow(/exactly one/i);
    expect(() => createUiResource({ uri: 'ui://aui/card', name: 'Card', text: 'not html' }))
      .toThrow(/HTML5/i);
    expect(createUiResource({
      uri: 'ui://aui/blob', name: 'Blob', blob: btoa('<!doctype html><html><body>ok</body></html>'),
    }).content.blob).toBeTypeOf('string');
    expect(() => createUiResource({ uri: 'ui://aui/blob', name: 'Blob', blob: btoa('not html') }))
      .toThrow(/HTML5/i);
  });

  it('builds nested stable tool metadata and preserves unrelated metadata safely', () => {
    expect(createUiToolMetadata('ui://aui/card', ['model', 'app', 'app'])).toEqual({
      ui: { resourceUri: 'ui://aui/card', visibility: ['model', 'app'] },
    });
    expect(withUiToolMetadata(
      { name: 'weather', _meta: { audit: { owner: 'aui' } } },
      'ui://aui/card',
      ['app'],
    )).toEqual({
      name: 'weather',
      _meta: {
        audit: { owner: 'aui' },
        ui: { resourceUri: 'ui://aui/card', visibility: ['app'] },
      },
    });
    expect(() => createUiToolMetadata(undefined, [])).toThrow(/visibility/i);
    expect(createUiToolMetadata('ui://aui/card', undefined, { legacyResourceUriKey: true })).toEqual({
      ui: { resourceUri: 'ui://aui/card' },
      'ui/resourceUri': 'ui://aui/card',
    });
    expect(() => createUiToolMetadata(undefined, ['app'], { legacyResourceUriKey: true })).toThrow(/resource URI/);
  });
});

describe('CSP and permission validation', () => {
  it('accepts only bare declared origins and controlled wildcards', () => {
    expect(validateResourceCsp({
      connectDomains: ['https://api.example.test', 'wss://stream.example.test'],
      resourceDomains: ['https://*.cdn.example.test'],
      frameDomains: ['https://video.example.test'],
      baseUriDomains: ['https://app.example.test'],
    })).toEqual({
      connectDomains: ['https://api.example.test', 'wss://stream.example.test'],
      resourceDomains: ['https://*.cdn.example.test'],
      frameDomains: ['https://video.example.test'],
      baseUriDomains: ['https://app.example.test'],
    });
    for (const value of [
      { connectDomains: ['javascript:alert(1)'] },
      { resourceDomains: ['wss://stream.example.test'] },
      { resourceDomains: ['https://cdn.example.test/file.js'] },
      { frameDomains: ['*'] },
      { baseUriDomains: ['https://user:pass@example.test'] },
      { unknownDomains: ['https://example.test'] },
    ]) {
      expect(() => validateResourceCsp(value)).toThrow(ProtocolError);
    }
  });

  it('rejects unknown/non-empty permission markers and creates an iframe allow list', () => {
    expect(validatePermissions({ camera: {}, clipboardWrite: {} }))
      .toEqual({ camera: {}, clipboardWrite: {} });
    expect(buildIframeAllow({ camera: {}, clipboardWrite: {} })).toBe('camera; clipboard-write');
    expect(() => validatePermissions({ payment: {} })).toThrow(/Unknown/i);
    expect(() => validatePermissions({ camera: { enabled: true } })).toThrow(/empty-object/i);
  });

  it('constructs restrictive default and declared CSP policies', () => {
    const defaults = buildMcpAppCsp();
    expect(defaults).toContain("default-src 'none'");
    expect(defaults).toContain("connect-src 'none'");
    expect(defaults).toContain("frame-src 'none'");
    expect(defaults).toContain("object-src 'none'");
    expect(buildMcpAppCsp({})).toContain("connect-src 'none'");
    expect(buildMcpAppCsp({ connectDomains: [] })).toContain("connect-src 'none'");
    const declared = buildMcpAppCsp({
      connectDomains: ['https://api.example.test'],
      resourceDomains: ['https://cdn.example.test'],
      frameDomains: ['https://video.example.test'],
      baseUriDomains: ['https://app.example.test'],
    });
    expect(declared).toContain("connect-src 'self' https://api.example.test");
    expect(declared).toContain('script-src \'self\' \'unsafe-inline\' https://cdn.example.test');
    expect(declared).toContain('frame-src https://video.example.test');
    expect(declared).toContain('base-uri https://app.example.test');
  });

  it('allows data: fonts only when the host opts in', () => {
    expect(buildMcpAppCsp()).toContain("font-src 'self';");
    expect(buildMcpAppCsp(undefined, {})).toContain("font-src 'self';");
    expect(buildMcpAppCsp(undefined, { allowDataFonts: false })).toContain("font-src 'self';");
    const opted = buildMcpAppCsp(undefined, { allowDataFonts: true });
    expect(opted).toContain("font-src 'self' data:;");
    expect(opted).toContain("connect-src 'none'");
    expect(buildMcpAppCsp({ resourceDomains: ['https://cdn.example.test'] }, { allowDataFonts: true }))
      .toContain("font-src 'self' data: https://cdn.example.test;");
  });
});

describe('client/server extension capability negotiation', () => {
  it('emits and detects the official extension capability and MIME type', () => {
    const capabilities = createMcpAppsClientCapabilities();
    expect(capabilities).toEqual({
      extensions: {
        [MCP_APPS_EXTENSION_ID]: { mimeTypes: [MCP_APP_MIME_TYPE] },
      },
    });
    expect(supportsMcpApps(capabilities)).toBe(true);
    expect(getMcpAppsCapability(capabilities)).toEqual({ mimeTypes: [MCP_APP_MIME_TYPE] });
  });

  it('fails closed for missing, malformed, or hostile capability records', () => {
    expect(supportsMcpApps({ extensions: {} })).toBe(false);
    expect(supportsMcpApps({ extensions: { [MCP_APPS_EXTENSION_ID]: { mimeTypes: 'html' } } })).toBe(false);
    const hostile = new Proxy({}, { ownKeys: () => { throw new Error('boom'); } });
    expect(() => getMcpAppsCapability(hostile)).not.toThrow();
    expect(getMcpAppsCapability(hostile)).toBeNull();
  });
});
