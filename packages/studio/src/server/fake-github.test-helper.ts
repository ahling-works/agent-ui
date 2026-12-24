import type { GhAnswer, GhRequest, GhRunner } from './github.js';

/**
 * GitHub as the share flow sees it: repositories with branches and files, and
 * pull requests against the real one. It answers the way `gh api` does, so the
 * code under test runs unchanged and nothing reaches the network.
 */

const REPOSITORY = 'ahling-works/agent-ui';

type Files = Map<string, string>;
type Branches = Map<string, Files>;
type FakePull = { number: number; state: 'open' | 'closed'; html_url: string; head: { label: string }; title: string; body: string };
type Body = Record<string, string> & { readonly default_branch_only?: boolean };
type Reply = { readonly code: number; readonly value: unknown };

export type FakeGitHubOptions = {
  readonly login?: string;
  readonly push?: boolean;
  /** How often a new fork answers "not there yet" before it is ready. */
  readonly forkDelay?: number;
  /** Decides an answer before the fake does, to break one step. */
  readonly intercept?: (method: string, path: string) => GhAnswer | undefined;
};

export type FakeGitHub = {
  readonly run: GhRunner;
  readonly requests: GhRequest[];
  readonly repositories: Map<string, Branches>;
  readonly pulls: FakePull[];
  /** The calls that change something, as "METHOD path". */
  readonly writes: () => readonly string[];
};

const base64 = (text: string) => Buffer.from(text).toString('base64');
const notFound: Reply = { code: 404, value: { message: 'Not Found', status: '404' } };

export function failedAnswer(code: number, message: string): GhAnswer {
  return { status: 'failed', stdout: JSON.stringify({ message, status: String(code) }), stderr: `gh: ${message} (HTTP ${code})` };
}

export function fakeGitHub({ login = 'octocat', push = false, forkDelay = 0, intercept }: FakeGitHubOptions = {}): FakeGitHub {
  const requests: GhRequest[] = [];
  const pulls: FakePull[] = [];
  const repositories = new Map<string, Branches>([[REPOSITORY, new Map([['main', new Map()]])]]);
  const fork = `${login}/agent-ui`;
  let waiting = forkDelay;

  const describe = (name: string) => ({ full_name: name, fork: name !== REPOSITORY, permissions: { push: name !== REPOSITORY || push }, ...(name === REPOSITORY ? {} : { parent: { full_name: REPOSITORY } }) });

  function reference(name: string, branch: string): Reply {
    if (name === fork && branch === 'main' && waiting > 0) {
      waiting -= 1;
      return { code: 409, value: { message: 'Git Repository is empty.', status: '409' } };
    }
    return repositories.get(name)?.has(branch) ? { code: 200, value: { object: { sha: `sha-of-${branch}` } } } : notFound;
  }

  function createReference(name: string, { ref, sha }: Body): Reply {
    const branch = ref!.replace('refs/heads/', '');
    if (sha !== 'sha-of-main') return { code: 422, value: { message: 'Object does not exist', status: '422' } };
    repositories.get(name)!.set(branch, new Map(repositories.get(REPOSITORY)!.get('main')));
    return { code: 201, value: {} };
  }

  function putFile(name: string, path: string, body: Body): Reply {
    const files = repositories.get(name)!.get(body['branch']!)!;
    const current = files.get(path);
    if (current !== undefined && body['sha'] !== `blob-${current.length}`) return { code: 409, value: { message: 'sha does not match', status: '409' } };
    files.set(path, Buffer.from(body['content']!, 'base64').toString());
    return { code: 200, value: {} };
  }

  function createPull({ title, body, head }: Body): Reply {
    const number = 40 + pulls.length;
    const pull: FakePull = { number, state: 'open', html_url: `https://github.com/${REPOSITORY}/pull/${number}`, head: { label: head! }, title: title!, body: body! };
    pulls.push(pull);
    return { code: 201, value: pull };
  }

  function read(path: string): Reply {
    const url = new URL(path, 'https://api.github.com/');
    const [, name = '', rest = ''] = /^\/repos\/([^/]+\/[^/]+)\/?(.*)$/.exec(url.pathname) ?? [];
    if (url.pathname === '/user') return { code: 200, value: { login } };
    if (rest === '') return repositories.has(name) ? { code: 200, value: describe(name) } : notFound;
    if (rest === 'pulls') return { code: 200, value: pulls.filter((pull) => pull.head.label === url.searchParams.get('head')) };
    if (rest.startsWith('git/ref/heads/')) return reference(name, rest.replace('git/ref/heads/', ''));
    const text = repositories.get(name)?.get(url.searchParams.get('ref')!)?.get(rest.replace('contents/', ''));
    return text === undefined ? notFound : { code: 200, value: { sha: `blob-${text.length}`, content: base64(text) } };
  }

  function write(path: string, body: Body): Reply {
    const [, name = '', rest = ''] = /^repos\/([^/]+\/[^/]+)\/(.*)$/.exec(path) ?? [];
    if (rest === 'forks') {
      repositories.set(fork, new Map([['main', new Map()]]));
      return { code: 202, value: describe(fork) };
    }
    if (rest === 'git/refs') return createReference(name, body);
    return rest === 'pulls' ? createPull(body) : putFile(name, rest.replace('contents/', ''), body);
  }

  const parts = ({ args }: GhRequest) => ({ method: args[4]!, path: args[5]! });

  return {
    requests, repositories, pulls,
    writes: () => requests.map(parts).filter(({ method }) => method !== 'GET').map(({ method, path }) => `${method} ${path}`),
    async run(request) {
      requests.push(request);
      const { method, path } = parts(request);
      const intercepted = intercept?.(method, path);
      if (intercepted) return intercepted;
      const { code, value } = method === 'GET' ? read(path) : write(path, JSON.parse(request.input!) as Body);
      return code < 300 ? { status: 'ok', stdout: JSON.stringify(value) } : { status: 'failed', stdout: JSON.stringify(value), stderr: `gh: (HTTP ${code})` };
    },
  };
}
