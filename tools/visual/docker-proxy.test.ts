import { describe, expect, it } from 'vitest';
import { proxyArguments } from './docker-proxy.mts';

describe('proxyArguments', () => {
  it('adds nothing on a host without a proxy', () => {
    expect(proxyArguments({})).toEqual([]);
  });

  it('names a remote proxy without its password and keeps the container network', () => {
    const args = proxyArguments({ HTTPS_PROXY: 'http://me:secret@proxy.example:3128', NO_PROXY: 'localhost' });
    expect(args).toEqual(['-e', 'HTTPS_PROXY', '-e', 'NO_PROXY']);
  });

  it('shares the host network only for a proxy on loopback', () => {
    expect(proxyArguments({ https_proxy: 'http://127.0.0.1:4000' })).toContain('host');
    expect(proxyArguments({ NO_PROXY: '127.0.0.1' })).not.toContain('host');
  });

  it('mounts extra certificate authorities read-only', () => {
    expect(proxyArguments({ NODE_EXTRA_CA_CERTS: '/ca.pem' })).toEqual([
      '-v', '/ca.pem:/etc/agent-ui-host-ca.pem:ro', '-e', 'NODE_EXTRA_CA_CERTS=/etc/agent-ui-host-ca.pem',
    ]);
  });
});
