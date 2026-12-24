import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

/**
 * GitHub through its own command line tool, which holds the sign-in. This code
 * never sees a token: it passes a fixed list of arguments and JSON on standard
 * input, and no shell is involved.
 */

export type GhRequest = { readonly args: readonly string[]; readonly input?: string; readonly timeoutMs: number };
export type GhAnswer =
  | { readonly status: 'ok'; readonly stdout: string }
  | { readonly status: 'failed'; readonly stdout: string; readonly stderr: string }
  | { readonly status: 'missing' }
  | { readonly status: 'timeout' };
export type GhRunner = (request: GhRequest) => Promise<GhAnswer>;

export type GitHubCall = { readonly method?: 'GET' | 'POST' | 'PUT'; readonly path: string; readonly body?: unknown };
export type GitHub = <T>(call: GitHubCall) => Promise<T>;

const READ_MS = 15_000;
const WRITE_MS = 30_000;
const MAX_ANSWER_BYTES = 10_000_000;

/** Why GitHub did not do something, in words a person can read. */
export class GitHubFailure extends Error {
  /** The HTTP status, when GitHub answered. */
  readonly code: number | undefined;
  /** True when a change was sent and nobody knows whether it was made. */
  readonly uncertain: boolean;

  constructor(message: string, { code, uncertain = false }: { readonly code?: number | undefined; readonly uncertain?: boolean } = {}) {
    super(message);
    this.name = 'GitHubFailure';
    this.code = code;
    this.uncertain = uncertain;
  }
}

/** The person's own environment, without the switches that make gh print what it sends. */
function quietEnvironment(): NodeJS.ProcessEnv {
  const { GH_DEBUG: _ghDebug, DEBUG: _debug, ...environment } = process.env;
  return { ...environment, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NO_COLOR: '1' };
}

export const runGh: GhRunner = ({ args, input, timeoutMs }) => new Promise((resolve) => {
  // Started outside the project, so a file named gh in there is never what runs.
  const options = { cwd: homedir(), env: quietEnvironment(), timeout: timeoutMs, maxBuffer: MAX_ANSWER_BYTES, windowsHide: true, encoding: 'utf8' } as const;
  const child = execFile('gh', [...args], options, (error, stdout, stderr) => {
    if (!error) return resolve({ status: 'ok', stdout });
    if (error.code === 'ENOENT') return resolve({ status: 'missing' });
    return resolve(error.killed ? { status: 'timeout' } : { status: 'failed', stdout, stderr });
  });
  // gh can stop before it has read everything. Its exit code says why.
  child.stdin?.on('error', () => undefined);
  child.stdin?.end(input ?? '');
});

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** One short line, without anything that looks like a token. */
function reason(text: string): string {
  const line = text.trim().split('\n')[0] ?? '';
  return line.replace(/\b(?:gh[a-z]_|github_pat_)\w+/g, '[hidden]').slice(0, 200).replace(/[.\s]+$/, '');
}

function refusal(stdout: string, stderr: string): GitHubFailure {
  const body = (parse(stdout) ?? {}) as { readonly message?: unknown; readonly status?: unknown; readonly errors?: readonly { readonly message?: unknown }[] };
  const code = Number(body.status ?? /\(HTTP (\d{3})\)/.exec(stderr)?.[1]);
  const detail = Array.isArray(body.errors) ? body.errors.find((entry) => typeof entry?.message === 'string')?.message : undefined;
  const said = [body.message, detail].filter((part): part is string => typeof part === 'string').map(reason).join('. ');
  return new GitHubFailure(`GitHub said "${said || reason(stderr) || 'no reason given'}".`, { code: Number.isInteger(code) ? code : undefined });
}

export function createGitHub(run: GhRunner): GitHub {
  return async <T>({ method = 'GET', path, body }: GitHubCall): Promise<T> => {
    const answer = await run({
      args: ['api', '--hostname', 'github.com', '--method', method, path, ...(body === undefined ? [] : ['--input', '-'])],
      ...(body === undefined ? {} : { input: JSON.stringify(body) }),
      timeoutMs: method === 'GET' ? READ_MS : WRITE_MS,
    });
    if (answer.status === 'missing') throw new GitHubFailure('The GitHub CLI is not installed.');
    if (answer.status === 'timeout') throw new GitHubFailure('GitHub did not answer in time.', { uncertain: method !== 'GET' });
    if (answer.status === 'failed') throw refusal(answer.stdout, answer.stderr);
    const value = parse(answer.stdout);
    if (value === undefined) throw new GitHubFailure('GitHub sent an answer that could not be read.');
    return value as T;
  };
}

/** The answer, or undefined when GitHub says the thing does not exist. */
export async function findOnGitHub<T>(github: GitHub, path: string): Promise<T | undefined> {
  try {
    return await github<T>({ path });
  } catch (error) {
    if (error instanceof GitHubFailure && error.code === 404) return undefined;
    throw error;
  }
}
