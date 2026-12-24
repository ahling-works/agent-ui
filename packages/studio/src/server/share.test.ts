import { describe, expect, it, vi } from 'vitest';
import type { CustomRecipe } from '@ahling_dev/agent-ui-core/recipes';
import { recipeFileText, type CommunityRecipe } from './community.js';
import { failedAnswer, fakeGitHub, type FakeGitHub } from './fake-github.test-helper.js';
import type { GhRunner } from './github.js';
import { createRecipeSharer, type RecipeSharer, type ShareResult } from './share.js';
import { plainMarkdown } from './share-text.js';

const FILE = 'community/recipes/octocat/release-check.recipe.json';
const BRANCH = 'community/octocat/release-check';
const FORK = 'octocat/agent-ui';
const REAL = 'ahling-works/agent-ui';

const recipe: CustomRecipe = {
  schemaVersion: 1, name: 'release-check', title: 'Release check', summary: 'Is it ready?', category: 'approvals',
  whenToUse: ['Use before a release.'],
  root: { id: 'root', component: 'Stack', props: { state: 'ready' }, children: [{ id: 'badge', component: 'Badge', props: { label: 'Ready' } }] },
};
const catalog = { isShipped: () => false, validate: () => [] };

function sharer(run: GhRunner, community: readonly CommunityRecipe[] = []) {
  const wait = vi.fn(async () => undefined);
  return { share: createRecipeSharer({ catalog, community, run, wait }), wait };
}

/** Looks at what would be shared, then shares exactly that. */
async function reviewAndShare(share: RecipeSharer, shared: CustomRecipe): Promise<ShareResult> {
  const review = await share(shared);
  return review.ok ? share(shared, String(review.answer['code'])) : review;
}

async function answer(github: FakeGitHub, changes: Partial<CustomRecipe> = {}, confirm = true) {
  const { share } = sharer(github.run);
  const result = await (confirm ? reviewAndShare(share, { ...recipe, ...changes }) : share({ ...recipe, ...changes }));
  if (!result.ok) throw new Error(result.message);
  return result.answer;
}

async function refusal(run: GhRunner, changes: Partial<CustomRecipe> = {}, community: readonly CommunityRecipe[] = []): Promise<string> {
  const result = await reviewAndShare(sharer(run, community).share, { ...recipe, ...changes });
  return result.ok ? `unexpected success: ${JSON.stringify(result.answer)}` : result.message;
}

describe('reviewing before sharing', () => {
  it('says what would be shared and changes nothing', async () => {
    const github = fakeGitHub();
    expect(await answer(github, {}, false)).toEqual({
      step: 'review', route: 'github', login: 'octocat', file: FILE, repository: REAL, title: 'Add community recipe: Release check', code: expect.any(String),
    });
    expect(github.requests.map(({ args }) => args)).toEqual([['api', '--hostname', 'github.com', '--method', 'GET', 'user']]);
  });

  it.each([
    ['is not installed', async () => ({ status: 'missing' as const })],
    ['is signed out', async () => ({ status: 'failed' as const, stdout: '', stderr: 'To get started with GitHub CLI, please run:  gh auth login' })],
    ['does not answer', async () => ({ status: 'timeout' as const })],
  ])('offers the filled-in page on GitHub when gh %s, even when confirmed', async (_why, run) => {
    for (const code of [undefined, 'made-up']) {
      const result = await sharer(run).share(recipe, code);
      if (!result.ok) throw new Error(result.message);
      const { url, ...rest } = result.answer;
      expect(rest).toEqual({ step: 'review', route: 'browser', repository: REAL, complete: true, file: 'community/recipes/YOUR_GITHUB_NAME/release-check.recipe.json' });
      const page = new URL(String(url));
      expect(page.origin + page.pathname).toBe('https://github.com/ahling-works/agent-ui/new/main/community/recipes');
      expect(page.searchParams.get('filename')).toBe('YOUR_GITHUB_NAME/release-check.recipe.json');
      expect(page.searchParams.get('value')).toBe(recipeFileText(recipe));
    }
  });

  it('leaves the recipe out of a link that would be too long', async () => {
    const run: GhRunner = async () => ({ status: 'missing' });
    const long = { ...recipe, whenToUse: Array.from({ length: 10 }, () => 'é'.repeat(400)) };
    const result = await sharer(run).share(long);
    if (!result.ok) throw new Error(result.message);
    expect(result.answer['complete']).toBe(false);
    expect(String(result.answer['url'])).toBe('https://github.com/ahling-works/agent-ui/new/main/community/recipes?filename=YOUR_GITHUB_NAME%2Frelease-check.recipe.json');
  });

  it('holds a recipe to the community rules first', async () => {
    const github = fakeGitHub();
    expect(await refusal(github.run, { summary: 'See https://acme.test' })).toMatch(/^Fix this before sharing: Remove the link "https:\/\/acme\.test"/);
    expect(await refusal(github.run, {}, [{ author: 'hubot', recipe }])).toContain('already the name of a community recipe by hubot');
    expect(github.writes()).toEqual([]);
  });
});

describe('sharing as someone who can push', () => {
  it('opens one pull request that adds one file', async () => {
    const github = fakeGitHub({ push: true });
    expect(await answer(github)).toEqual({ step: 'done', url: `https://github.com/${REAL}/pull/40`, number: 40, updated: false });
    expect(github.writes()).toEqual([`POST repos/${REAL}/git/refs`, `PUT repos/${REAL}/contents/${FILE}`, `POST repos/${REAL}/pulls`]);
    expect([...github.repositories.get(REAL)!.get(BRANCH)!]).toEqual([[FILE, recipeFileText(recipe)]]);
    expect(github.repositories.get(REAL)!.get('main')!.size).toBe(0);
    expect(github.pulls[0]!.head.label).toBe(`ahling-works:${BRANCH}`);
    expect(github.pulls[0]!.body).toBe([
      '**Release check**', '', `Adds \`${FILE}\`.`, '', '### What it shows', '', 'Is it ready?', '',
      '### When to use it', '', '- Use before a release.', '', '### Components', '', 'Badge, Stack', '', 'Shared from Agent UI Studio.',
    ].join('\n'));
  });

  it('gives every call a time limit and passes text only on standard input', async () => {
    const github = fakeGitHub({ push: true });
    const label = '</script>$(touch /tmp/x)`id`; rm -rf ~ && echo "\' @someone';
    const root = { ...recipe.root, children: [{ id: 'badge', component: 'Badge', props: { label } }] };
    await answer(github, { title: label, root });
    for (const { args, timeoutMs } of github.requests) {
      expect(timeoutMs).toBeGreaterThan(0);
      expect(args.join(' ')).not.toMatch(/script|touch|someone/);
    }
    expect(github.repositories.get(REAL)!.get(BRANCH)!.get(FILE)).toBe(recipeFileText({ ...recipe, title: label, root }));
    const { title, body } = github.pulls[0]!;
    expect(body).toContain('&lt;/script&gt;\\$(touch /tmp/x)\\`id\\`; rm -rf \\~ &amp;&amp; echo "\' @&#8203;someone');
    expect(title + body).not.toMatch(/@someone/);
  });
});

describe('sharing only what was reviewed', () => {
  const changed = { step: 'review', route: 'github', changed: true };

  it('asks again when the recipe changed after the review, and then shares the new one', async () => {
    const github = fakeGitHub({ push: true });
    const { share } = sharer(github.run);
    const first = await share(recipe);
    const edited = { ...recipe, summary: 'Edited by the assistant.' };
    const second = await share(edited, first.ok ? String(first.answer['code']) : '');
    expect(second).toMatchObject({ ok: true, answer: changed });
    expect(github.writes()).toEqual([]);
    expect(await share(edited, second.ok ? String(second.answer['code']) : '')).toMatchObject({ ok: true, answer: { step: 'done' } });
  });

  it('takes a code once, and only one it gave', async () => {
    const github = fakeGitHub({ push: true });
    const { share } = sharer(github.run);
    expect(await share(recipe, 'made-up')).toMatchObject({ ok: true, answer: changed });
    const review = await share(recipe);
    const code = review.ok ? String(review.answer['code']) : '';
    expect(await share(recipe, code)).toMatchObject({ answer: { step: 'done' } });
    const writes = github.writes().length;
    expect(await share(recipe, code)).toMatchObject({ ok: true, answer: changed });
    expect(github.writes()).toHaveLength(writes);
  });
});

describe('sharing through a fork', () => {
  it('makes the fork, waits for it, and opens the pull request from it', async () => {
    const github = fakeGitHub({ forkDelay: 2 });
    const { share, wait } = sharer(github.run);
    expect(await reviewAndShare(share, recipe)).toEqual({ ok: true, answer: { step: 'done', url: `https://github.com/${REAL}/pull/40`, number: 40, updated: false } });
    expect(wait).toHaveBeenCalledTimes(2);
    expect(github.writes()).toEqual([`POST repos/${REAL}/forks`, `POST repos/${FORK}/git/refs`, `PUT repos/${FORK}/contents/${FILE}`, `POST repos/${REAL}/pulls`]);
    expect(github.pulls[0]!.head.label).toBe(`octocat:${BRANCH}`);
    expect([...github.repositories.get(REAL)!.keys()]).toEqual(['main']);
  });

  it('stops waiting for a fork that never answers', async () => {
    const github = fakeGitHub({ forkDelay: 1_000 });
    expect(await refusal(github.run)).toBe(
      `Could not use your new fork. GitHub is still making the copy. Wait a minute first. Already on GitHub: your fork ${FORK}. No pull request was opened. Share again to carry on from there.`,
    );
    expect(github.requests.length).toBeLessThan(20);
  });

  it('reuses the fork next time', async () => {
    const github = fakeGitHub();
    await answer(github);
    await answer(github, { name: 'other-recipe' });
    expect(github.writes().filter((write) => write.endsWith('/forks'))).toHaveLength(1);
  });
});

describe('sharing the same recipe again', () => {
  it('updates the file in the open pull request', async () => {
    const github = fakeGitHub();
    await answer(github);
    const before = github.writes().length;
    expect(await answer(github, { summary: 'Is it really ready?' })).toEqual({ step: 'done', url: `https://github.com/${REAL}/pull/40`, number: 40, updated: true });
    expect(github.writes().slice(before)).toEqual([`PUT repos/${FORK}/contents/${FILE}`]);
    expect(github.repositories.get(FORK)!.get(BRANCH)!.get(FILE)).toContain('Is it really ready?');
    expect(github.pulls).toHaveLength(1);
  });

  it('writes nothing when the open pull request already has this version', async () => {
    const github = fakeGitHub();
    await answer(github);
    const before = github.writes().length;
    expect(await answer(github)).toMatchObject({ number: 40, updated: true });
    expect(github.writes()).toHaveLength(before);
  });

  it('starts a fresh branch from main once the pull request was closed, and finds that one next time', async () => {
    const github = fakeGitHub();
    await answer(github);
    github.pulls[0]!.state = 'closed';
    const old = github.repositories.get(FORK)!.get(BRANCH);
    expect(await answer(github, { summary: 'Second try.' })).toMatchObject({ number: 41, updated: false });
    expect(github.pulls[1]!.head.label).toBe(`octocat:${BRANCH}.2`);
    expect(github.repositories.get(FORK)!.get(BRANCH)).toBe(old);
    expect(old!.get(FILE)).toBe(recipeFileText(recipe));
    expect(await answer(github, { summary: 'Third try.' })).toMatchObject({ number: 41, updated: true });
  });

  it('refuses a recipe that is already published word for word, and replaces one that changed', async () => {
    const github = fakeGitHub({ push: true });
    github.repositories.get(REAL)!.get('main')!.set(FILE, recipeFileText(recipe));
    expect(await refusal(github.run, {}, [{ author: 'octocat', recipe }])).toContain('already in the community section');
    expect(github.writes()).toEqual([]);
    const result = await reviewAndShare(sharer(github.run, [{ author: 'octocat', recipe }]).share, { ...recipe, summary: 'Better.' });
    expect(result).toMatchObject({ ok: true, answer: { updated: false } });
  });
});

describe('a failure half way', () => {
  it('says what is on GitHub, and carries on from there', async () => {
    let broken = true;
    const github = fakeGitHub({ intercept: (method, path) => (broken && method === 'POST' && path.endsWith('/pulls') ? failedAnswer(500, 'Server Error') : undefined) });
    expect(await refusal(github.run)).toBe(
      `Could not open the pull request. GitHub said "Server Error". Already on GitHub: your fork ${FORK}, the branch ${BRANCH} in ${FORK}, the recipe file. No pull request was opened. Share again to carry on from there.`,
    );
    broken = false;
    const before = github.writes().length;
    expect(await answer(github)).toMatchObject({ number: 40, updated: false });
    expect(github.writes().slice(before)).toEqual([`POST repos/${REAL}/pulls`]);
  });

  it('says when nothing was created', async () => {
    const github = fakeGitHub({ push: true, intercept: (method) => (method === 'POST' ? failedAnswer(403, 'Resource not accessible') : undefined) });
    expect(await refusal(github.run)).toBe('Could not create the branch. GitHub said "Resource not accessible". Nothing was created on GitHub.');
  });

  it('does not claim to know what a change did when GitHub went silent', async () => {
    const github = fakeGitHub({ push: true, intercept: (method) => (method === 'POST' ? { status: 'timeout' } : undefined) });
    expect(await refusal(github.run)).toBe('Could not create the branch. GitHub did not answer in time. This step may still have gone through. Share again to check and carry on.');
  });

  it('never repeats a token', async () => {
    const github = fakeGitHub({ push: true, intercept: (method) => (method === 'POST' ? failedAnswer(401, 'Bad credentials ghp_abc123DEF') : undefined) });
    const message = await refusal(github.run);
    expect(message).toContain('Bad credentials [hidden]');
    expect(message).not.toContain('abc123');
  });

  it('shares once when the button is pressed twice', async () => {
    const github = fakeGitHub();
    const { share } = sharer(github.run);
    const review = await share(recipe);
    const code = review.ok ? String(review.answer['code']) : '';
    const results = await Promise.all([share(recipe, code), share(recipe, code)]);
    expect(results.map(({ ok }) => ok).sort()).toEqual([false, true]);
    expect(github.pulls).toHaveLength(1);
  });
});

describe('plainMarkdown', () => {
  it.each([
    ['@someone and @org/team', '@&#8203;someone and @&#8203;org/team'],
    ['fixes #12, GH-12 and a/b#3', 'fixes #&#8203;12, GH-&#8203;12 and a/b#&#8203;3'],
    ['<img src=x onerror=alert(1)>', '&lt;img src=x onerror=alert(1)&gt;'],
    ['&#64;someone', '&amp;#&#8203;64;someone'],
    ['[x](https://example.com) **b**', '\\[x\\](https://example.com) \\*\\*b\\*\\*'],
    ['one\n\n# two\n- three', 'one # two - three'],
    ['# Heading', '\\# Heading'],
    ['- item', '\\- item'],
    ['1. item', '1\\. item'],
  ])('writes %j as text', (text, expected) => {
    expect(plainMarkdown(text)).toBe(expected);
  });
});
