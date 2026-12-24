import { setTimeout as delay } from 'node:timers/promises';
import { findOnGitHub, GitHubFailure, type GitHub } from './github.js';

/**
 * Opens the pull request that shares one recipe, or updates the one that is
 * already open.
 *
 * Every step first looks at what is there, so sharing again after a failure
 * carries on from where it stopped instead of starting a second copy.
 */

export const REPOSITORY = 'ahling-works/agent-ui';
const BASE = 'main';
const FORK_CHECKS = 10;
const FORK_WAIT_MS = 3_000;
const MAX_BRANCHES = 20;

export type SharePlan = {
  readonly login: string;
  readonly name: string;
  /** Where the recipe goes in the repository. */
  readonly file: string;
  readonly text: string;
  readonly title: string;
  readonly body: string;
};
export type SharedPull = { readonly url: string; readonly number: number; readonly updated: boolean };
export type Wait = (milliseconds: number) => Promise<unknown>;

type Repository = { readonly full_name: string; readonly fork?: boolean; readonly parent?: { readonly full_name?: string }; readonly permissions?: { readonly push?: boolean } };
type Reference = { readonly object: { readonly sha: string } };
type Contents = { readonly sha: string; readonly content?: string };
type Pull = { readonly html_url: string; readonly number: number; readonly state: string; readonly head?: { readonly label?: string | null } };
type Spot = { readonly branch: string; readonly open?: Pull };

/** Sharing stopped. The message says what is on GitHub now. */
export class ShareFailure extends Error {
  override readonly name = 'ShareFailure';
}

class Publisher {
  /** What this run put on GitHub, in the order it happened. */
  readonly #created: string[] = [];
  readonly #github: GitHub;
  readonly #plan: SharePlan;
  readonly #wait: Wait;

  constructor(github: GitHub, plan: SharePlan, wait: Wait) {
    this.#github = github;
    this.#plan = plan;
    this.#wait = wait;
  }

  async publish(): Promise<SharedPull> {
    const target = await this.#target();
    const { branch, open } = await this.#spot(target);
    if (open) {
      await this.#step('update the recipe in the open pull request', () => this.#putFile(target, branch));
      return { url: open.html_url, number: open.number, updated: true };
    }
    await this.#refuseUnchanged();
    await this.#ensureBranch(target, branch);
    await this.#step('add the recipe to the branch', () => this.#putFile(target, branch));
    this.#created.push('the recipe file');
    const { title, body } = this.#plan;
    const pull = await this.#step('open the pull request', () => this.#github<Pull>({
      method: 'POST', path: `repos/${REPOSITORY}/pulls`, body: { title, body, base: BASE, head: `${ownerOf(target)}:${branch}` },
    }));
    return { url: pull.html_url, number: pull.number, updated: false };
  }

  async #step<T>(doing: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof GitHubFailure)) throw error;
      throw new ShareFailure(`Could not ${doing}. ${error.message} ${this.#state(error.uncertain)}`);
    }
  }

  #state(uncertain: boolean): string {
    const created = this.#created.length > 0 ? [`Already on GitHub: ${this.#created.join(', ')}.`] : [];
    if (uncertain) return [...created, 'This step may still have gone through. Share again to check and carry on.'].join(' ');
    return created.length > 0 ? `${created[0]} No pull request was opened. Share again to carry on from there.` : 'Nothing was created on GitHub.';
  }

  /** The repository to write to: the real one for people who may push to it, otherwise their fork. */
  async #target(): Promise<string> {
    const upstream = await this.#step('check your access to the repository', () => this.#github<Repository>({ path: `repos/${REPOSITORY}` }));
    if (upstream.permissions?.push === true) return REPOSITORY;
    const own = `${this.#plan.login}/${REPOSITORY.split('/')[1]}`;
    const existing = await this.#step('look for your fork', () => findOnGitHub<Repository>(this.#github, `repos/${own}`));
    if (existing?.fork === true && existing.parent?.full_name === REPOSITORY) return existing.full_name;
    const fork = await this.#step('create your fork', () => this.#github<Repository>({
      method: 'POST', path: `repos/${REPOSITORY}/forks`, body: { default_branch_only: true },
    }));
    this.#created.push(`your fork ${fork.full_name}`);
    await this.#step('use your new fork', () => this.#forkReady(fork.full_name));
    return fork.full_name;
  }

  /** GitHub answers before the copy is finished, so this waits for its main branch to appear. */
  async #forkReady(fork: string): Promise<void> {
    for (let check = 0; check < FORK_CHECKS; check += 1) {
      if (await this.#branchReady(fork)) return;
      await this.#wait(FORK_WAIT_MS);
    }
    throw new GitHubFailure('GitHub is still making the copy. Wait a minute first.');
  }

  async #branchReady(fork: string): Promise<boolean> {
    try {
      return await findOnGitHub(this.#github, `repos/${fork}/git/ref/heads/${BASE}`) !== undefined;
    } catch (error) {
      // An empty repository answers 409 until the copy is finished.
      if (error instanceof GitHubFailure && error.code === 409) return false;
      throw error;
    }
  }

  /**
   * The branch for this recipe, with its open pull request when there is one. A
   * branch whose pull request was merged or closed is left alone and the next
   * name is used. The dot keeps those names apart from other recipes' names.
   */
  async #spot(target: string): Promise<Spot> {
    const first = `community/${this.#plan.login}/${this.#plan.name}`;
    for (let attempt = 1; attempt <= MAX_BRANCHES; attempt += 1) {
      const branch = attempt === 1 ? first : `${first}.${attempt}`;
      const pulls = await this.#step('look for an earlier pull request', () => this.#pullsFrom(`${ownerOf(target)}:${branch}`));
      const open = pulls.find((pull) => pull.state === 'open');
      if (open) return { branch, open };
      if (pulls.length === 0) return { branch };
    }
    throw new ShareFailure(`"${this.#plan.name}" was already shared ${MAX_BRANCHES} times. Give the recipe a new name. Nothing was created on GitHub.`);
  }

  async #pullsFrom(head: string): Promise<readonly Pull[]> {
    const pulls = await this.#github<readonly Pull[]>({ path: `repos/${REPOSITORY}/pulls?state=all&per_page=100&head=${encodeURIComponent(head)}` });
    // GitHub ignores a filter it cannot read and returns every pull request.
    return pulls.filter((pull) => pull.head?.label === head);
  }

  async #refuseUnchanged(): Promise<void> {
    const published = await this.#step('read the published recipes', () => this.#fileOn(REPOSITORY, BASE));
    if (published && textOf(published) === this.#plan.text) {
      throw new ShareFailure('This recipe is already in the community section. Change something before you share it again. Nothing was created on GitHub.');
    }
  }

  async #ensureBranch(target: string, branch: string): Promise<void> {
    const existing = await this.#step('look for the branch', () => findOnGitHub<Reference>(this.#github, `repos/${target}/git/ref/heads/${branch}`));
    if (!existing) {
      const main = await this.#step('read the main branch', () => this.#github<Reference>({ path: `repos/${REPOSITORY}/git/ref/heads/${BASE}` }));
      await this.#step('create the branch', () => this.#github({
        method: 'POST', path: `repos/${target}/git/refs`, body: { ref: `refs/heads/${branch}`, sha: main.object.sha },
      }));
    }
    this.#created.push(`the branch ${branch} in ${target}`);
  }

  #fileOn(repository: string, branch: string): Promise<Contents | undefined> {
    return findOnGitHub<Contents>(this.#github, `repos/${repository}/contents/${this.#plan.file}?ref=${encodeURIComponent(branch)}`);
  }

  async #putFile(target: string, branch: string): Promise<void> {
    const { file, login, name, text } = this.#plan;
    const current = await this.#fileOn(target, branch);
    if (current && textOf(current) === text) return;
    await this.#github({
      method: 'PUT',
      path: `repos/${target}/contents/${file}`,
      body: {
        message: `community: ${current ? 'Update' : 'Add'} ${name} by ${login}`,
        content: Buffer.from(text).toString('base64'),
        branch,
        ...(current ? { sha: current.sha } : {}),
      },
    });
  }
}

function ownerOf(repository: string): string {
  return repository.split('/')[0]!;
}

function textOf({ content = '' }: Contents): string {
  return Buffer.from(content, 'base64').toString('utf8');
}

export function publishPullRequest(github: GitHub, plan: SharePlan, wait: Wait = delay): Promise<SharedPull> {
  return new Publisher(github, plan, wait).publish();
}
