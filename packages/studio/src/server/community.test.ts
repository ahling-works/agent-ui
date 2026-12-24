import { describe, expect, it } from 'vitest';
import type { CompositionIssue, CompositionNode, CustomRecipe } from '@ahling_dev/agent-ui-core/recipes';
import { refusedLink } from './community-links.js';
import {
  COMMUNITY_MAX_BYTES, checkCommunityRecipes, communityFile, recipeFileText, type CommunityFile,
} from './community.js';

function recipe(changes: Partial<CustomRecipe> = {}): CustomRecipe {
  return {
    schemaVersion: 1, name: 'release-check', title: 'Release check', summary: 'Is it ready?', category: 'approvals',
    whenToUse: ['Use before a release.'],
    root: { id: 'root', component: 'Stack', props: { state: 'ready' } },
    ...changes,
  };
}

function file(changes: Partial<CommunityFile> = {}, contents: Partial<CustomRecipe> = {}): CommunityFile {
  return { ...communityFile({ author: 'octocat', recipe: recipe(contents) }), ...changes };
}

const unknownComponent = (node: CompositionNode): readonly CompositionIssue[] => (node.component === 'Stack'
  ? [{ code: 'unknown-prop', severity: 'warning', nodeId: 'root', message: 'Only a warning.' }]
  : [{ code: 'unknown-component', severity: 'error', nodeId: 'root', message: `No component is named "${node.component}".` }]);
const catalog = { isShipped: (name: string) => name === 'dashboard', validate: unknownComponent };

const check = (...files: readonly CommunityFile[]) => checkCommunityRecipes(files, catalog);
const messages = (...files: readonly CommunityFile[]) => check(...files).problems.map(({ message }) => message);

describe('checkCommunityRecipes', () => {
  it('accepts a good recipe, and nothing at all', () => {
    expect(check(file())).toEqual({ recipes: [{ author: 'octocat', recipe: recipe() }], problems: [] });
    expect(check()).toEqual({ recipes: [], problems: [] });
  });

  it('sorts recipes by name, whoever made them', () => {
    const files = [
      communityFile({ author: 'a-person', recipe: recipe({ name: 'second' }) }),
      communityFile({ author: 'z-person', recipe: recipe({ name: 'first' }) }),
    ];
    expect(check(...files).recipes.map((entry) => [entry.author, entry.recipe.name])).toEqual([['z-person', 'first'], ['a-person', 'second']]);
  });

  it.each<[string, CommunityFile, RegExp]>([
    ['text that is not JSON', file({ text: '{' }), /not valid JSON/],
    ['a document that is not a recipe', file({ text: JSON.stringify({ ...recipe(), extra: 1 }) }), /extra/],
    ['a file name that differs from the recipe name', file({ path: 'octocat/other.recipe.json' }), /has to be named release-check\.recipe\.json/],
    ['a folder that is not a GitHub name', file({ path: 'YOUR_GITHUB_NAME/release-check.recipe.json' }), /"YOUR_GITHUB_NAME" is not a GitHub name/],
    ['a GitHub name that is too long', file({ path: `${'a'.repeat(40)}/release-check.recipe.json` }), /is not a GitHub name/],
    ['a file outside an author folder', file({ path: 'release-check.recipe.json' }), /in a folder named after your GitHub name/],
    ['the name of a shipped recipe', file({ path: 'octocat/dashboard.recipe.json', text: recipeFileText(recipe({ name: 'dashboard' })) }), /ships with the kit/],
    ['a tree the catalog refuses', file({}, { root: { id: 'root', component: 'Retired', props: {} } }), /No component is named "Retired"/],
    ['a file over 64 KB', file({ bytes: COMMUNITY_MAX_BYTES + 1 }), /The file is 65 KB\. The limit is 64 KB/],
    ['a link', file({ regular: false, text: '' }), /Only plain files/],
    ['another kind of file', file({ path: 'octocat/notes.md' }), /Only plain files/],
    ['a link to a real site', file({}, { summary: 'See https://acme.test/x' }), /Remove the link "https:\/\/acme\.test/],
  ])('refuses %s', (_what, bad, message) => {
    const { recipes, problems } = check(bad);
    expect(recipes).toEqual([]);
    expect(problems).toEqual([{ path: bad.path, message: expect.stringMatching(message) }]);
  });

  it('accepts what sits right at each limit', () => {
    expect(messages(file({ bytes: COMMUNITY_MAX_BYTES }))).toEqual([]);
    expect(messages(communityFile({ author: 'a'.repeat(39), recipe: recipe() }))).toEqual([]);
    expect(messages(communityFile({ author: 'Octo-Cat-9', recipe: recipe() }))).toEqual([]);
    expect(messages(file({}, { summary: 'See https://docs.example.com/x' }))).toEqual([]);
  });

  it('refuses a name two people use, and says so to both', () => {
    const other = communityFile({ author: 'hubot', recipe: recipe() });
    expect(messages(file(), other)).toEqual([
      '"release-check" is already the name of a community recipe by hubot. Pick another name.',
      '"release-check" is already the name of a community recipe by octocat. Pick another name.',
    ]);
    expect(messages(file(), communityFile({ author: 'hubot', recipe: recipe({ name: 'other' }) }))).toEqual([]);
  });

  it('allows only an empty marker that keeps the folder', () => {
    const marker = { path: '.gitkeep', regular: true, bytes: 0, text: '' };
    expect(messages(marker)).toEqual([]);
    expect(messages({ ...marker, bytes: 4 })).toHaveLength(1);
    expect(messages({ ...marker, regular: false })).toHaveLength(1);
    expect(messages({ ...marker, path: 'octocat/.gitkeep' })).toHaveLength(1);
  });

  it('finds a link at any depth, in a value or a key', () => {
    const root = (props: Record<string, unknown>) => ({ root: { id: 'root', component: 'Stack', props } });
    expect(messages(file({}, root({ rows: [{ cells: [{ href: 'http://evil.test' }] }] })))).toHaveLength(1);
    expect(messages(file({}, root({ labels: { 'https://evil.test/': 'x' } })))).toHaveLength(1);
    const deep = `${'['.repeat(20_000)}"https://evil.test"${']'.repeat(20_000)}`;
    const text = recipeFileText(recipe(root({ rows: 0 }))).replace('"rows": 0', `"rows": ${deep}`);
    expect(messages(file({ text }))).toHaveLength(1);
  });
});

describe('refusedLink', () => {
  it.each([
    'https://example.com', 'http://example.org/a?b=c#d', 'https://api.example.net:8443/v1', 'HTTPS://EXAMPLE.COM/',
    'Read https://example.com.', '(see https://example.com)', '[guide](https://docs.example.org), then ask', '<a href="https://example.com">x</a>',
    '{"url":"https://example.com","next":1}', 'www.example.com', '//cdn.example.com/x.png', 'wss://live.example.com/socket',
    '/reports/42', './file.pdf', 'someone@acme.test', 'Data: 3 rows', 'Here is the data: sales, costs', 'metadata:x', 'const f = (data: string) => data',
    'File: report.pdf', 'Source file: notes.txt', 'Learn JavaScript: the basics', '// a comment', 'localhost:3000', 'Ratio 3:1', 'C:\\Users\\me',
    'Use https: it is safer', 'https://', 'Node.js and index.ts', '', 'https:\\/\\/example.com\\/x', 'https://example.com?a=1&amp;b=2', 'Q&A: R&D &#8212; notes &#99999999;',
  ])('allows %j', (text) => {
    expect(refusedLink(text)).toBeUndefined();
  });

  it.each([
    'https://acme.test', 'http://localhost:3000', 'ftp://files.acme.test', 'ui://agent-ui/builder', 'www.acme.test', 'see www.acme.test now',
    'https://example.com.evil.test', 'https://notexample.com', 'https://example.community', 'https://example.com@evil.test', 'https://user:pass@example.com@evil.test/',
    'https://example.com\\@evil.test', 'https://evil.test#example.com', 'https://evil.test/example.com', 'https://example.com,.evil.test/', 'https://example.com\u00ad.evil.test',
    'https:evil.test', 'https:/evil.test', 'https:\\\\evil.test', '//evil.test/x.png', '\\\\evil.test\\x', '/\\evil.test', '<img src="//evil.test/x.png">', '[x](//evil.test)',
    'ht\ntps://evil.test', ' \u0001https://evil.test', 'https://example.com/?to=https://evil.test', 'https://ex%61mple.com.evil.test', 'https://1.1.1.1',
    'javascript:alert(1)', ' JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'javascript: alert(1)', '[x](javascript:alert(1))', '<a href="javascript: alert(1)">', 'vbscript:msgbox(1)',
    'data:text/html,<b>x</b>', 'data:,x', 'data:;base64,eA==', 'data: text/html,<script>', '![x](data:image/png;base64,eA==)', 'da\tta:text/html,x',
    '[x](https://example.com\\@evil.test)', '[x](https&colon;//evil.test)', '[x](https://example.com&#46;evil.test)', '[x](java&#x73;cript&#58;alert(1))',
    'file:///etc/passwd', 'open file:///etc/passwd', 'file:notes.txt',
  ])('refuses %j', (text) => {
    expect(refusedLink(text)).toBeTypeOf('string');
  });

  it('stays fast on long text', () => {
    const started = performance.now();
    for (const part of ['a', 'https:', '"', '= ', 'www.', 'example.', 'data: ', '//']) refusedLink(part.repeat(Math.floor(60_000 / part.length)));
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});
