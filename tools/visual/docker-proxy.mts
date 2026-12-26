/** Where the container reads the host's extra certificate authorities. */
const CA_PATH = '/etc/agent-ui-host-ca.pem';
const PROXY_NAMES = ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'NO_PROXY', 'no_proxy'];

function isLoopback(proxy: string) {
  try {
    const { hostname } = new URL(proxy);
    return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.');
  } catch {
    return false;
  }
}

/**
 * `docker run` arguments that let the container install packages from behind
 * the host's proxy. Empty on a host without one. Variables are passed by name,
 * so a proxy password never appears in a process list. A proxy on the host's
 * own loopback is out of reach from a container network, so only then does the
 * container share the host's.
 */
export function proxyArguments(env: NodeJS.ProcessEnv = process.env): string[] {
  const set = PROXY_NAMES.filter((name) => env[name]);
  const args = set.flatMap((name) => ['-e', name]);
  if (set.some((name) => !/^no_/i.test(name) && isLoopback(env[name]!))) args.push('--network', 'host');
  if (env.NODE_EXTRA_CA_CERTS) {
    args.push('-v', `${env.NODE_EXTRA_CA_CERTS}:${CA_PATH}:ro`, '-e', `NODE_EXTRA_CA_CERTS=${CA_PATH}`);
  }
  return args;
}
