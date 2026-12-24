import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { communityPage } from './lib/community.mts';
import { renderPage as pageShell } from './lib/layout.mts';
import { renderMarkdown, rewriteMarkdownLinks } from './program/lib/markdown.mts';
import { ensureBuilt, renderPage } from './render-page.test-helper.mts';
import {
  acceptWorkingEdit, discardWorkingEdit, openWorkingCopy, proposeWorkingEdit, receiveWorkingRevision,
  selectWorkingRange, workingContext,
} from './client/showcase-recipes/artifact-working-copy.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const dist = join(here, 'dist');
const outDir = join(here, 'dist-program');

/* One file, sequential tests: both suites build into docs-site/dist and
   node --test runs FILES in parallel, so two files would race on rm -rf. */
function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

function treeHash() {
  const hash = createHash('sha256');
  for (const file of walk(outDir)) {
    hash.update(file.slice(outDir.length));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

function build() {
  execFileSync(process.execPath, [join(here, 'program', 'build.mts')], { cwd: repoRoot, stdio: 'pipe' });
}

const shareCases = [
  { tag: 'empty-state', name: 'actionLabel', invalid: 'a'.repeat(131), corrected: 'Create receipt', textProp: 'title' },
  {
    tag: 'data-grid', name: 'formatting',
    invalid: '[{"key":"total","op":"gt","value":1e400,"tone":"info"}]',
    corrected: '[{"key":"total","op":"gt","value":100,"tone":"info"}]',
    textProp: 'label',
  },
];

test('catalog search finds a component by a named presentation', async () => {
  const win = await renderPage('index.html');
  try {
    const query = win.document.querySelector('#nav-search');
    const card = win.document.querySelector('[data-search-scope="index"][data-search-item="UnreadDot"]');
    query.value = 'Unread presence';
    query.dispatchEvent(new win.Event('input', { bubbles: true }));

    assert.equal(card.hidden, false);
    assert.match(card.getAttribute('href'), /components\/aui-unread-dot\.html$/);
    assert.match(win.document.querySelector('[data-search-status="nav"]').textContent, /match "Unread presence"/);
  } finally {
    await win.close();
  }
});

test('switching a named variant updates the live preview, fields, and HTML', async () => {
  const win = await renderPage('components/aui-activity-line.html');
  try {
    const picker = win.document.querySelector('[data-example-variant]');
    const example = picker.closest('[data-example]');
    assert.equal(win.document.querySelectorAll('[data-example-variant]').length, 1);
    assert.equal(picker.disabled, false);
    picker.value = 'indexing-complete';
    picker.dispatchEvent(new win.Event('change', { bubbles: true }));

    const activity = example.querySelector('[name="activity"]');
    assert.equal(activity.value, 'Indexed the policy folder');
    assert.equal(example.querySelector('[data-example-stage] aui-activity-line').activity, activity.value);
    assert.match(example.querySelector('.example-code code').textContent, /Indexed the policy folder/);

    activity.value = 'Indexed the project';
    activity.dispatchEvent(new win.Event('input', { bubbles: true }));
    assert.equal(picker.value, 'custom');
    example.querySelector('[data-controls-reset]').click();
    assert.equal(picker.value, 'preview');
  } finally {
    await win.close();
  }
});

test('the live Select snippet preserves the current option and escaped text', async () => {
  const win = await renderPage('components/aui-select.html');
  try {
    const example = win.document.querySelector('[data-example-controls-panel]').closest('[data-example]');
    const field = example.querySelector('[name="label"]');
    field.value = 'Review &amp; support';
    field.dispatchEvent(new win.Event('input', { bubbles: true }));

    const snippet = example.querySelector('.example-code code').textContent;
    assert.match(snippet, /el\.value = "operations";/);
    assert.match(snippet, /label="Review &amp;amp; support"/);
    assert.doesNotMatch(snippet, /\n  value=/);
  } finally {
    await win.close();
  }
});

test('the playground applies a named variant and keeps the selected stage palette', async () => {
  const win = await renderPage('playground.html');
  try {
    const component = win.document.querySelector('[data-playground-entry]');
    component.value = 'SplitShell';
    component.dispatchEvent(new win.Event('change', { bubbles: true }));

    const host = win.document.querySelector('[data-playground-host]');
    const picker = host.querySelector('[data-example-variant]');
    const palette = host.querySelector('[data-stage="palette"]');
    const stage = host.querySelector('[data-example-stage]');

    palette.value = 'danger';
    palette.dispatchEvent(new win.Event('change', { bubbles: true }));
    picker.value = 'trailing-inspector';
    picker.dispatchEvent(new win.Event('change', { bubbles: true }));

    assert.equal(stage.getAttribute('data-palette'), 'danger');
    assert.equal(stage.querySelector('aui-split-shell').handleEdge, 'trailing');
    assert.match(host.querySelector('.example-code code').textContent, /trailing/);
  } finally {
    await win.close();
  }
});

test('the live DiffView example imports the published module after a variant change', async () => {
  const win = await renderPage('components/aui-diff.html');
  try {
    const picker = win.document.querySelector('[data-example-variant]');
    const example = picker.closest('[data-example]');
    const snippet = example.querySelector('.example-code code');
    assert.match(snippet.textContent, /components\/diff-view'/);
    picker.value = picker.options[1].value;
    picker.dispatchEvent(new win.Event('change', { bubbles: true }));
    assert.match(snippet.textContent, /components\/diff-view'/);
  } finally {
    await win.close();
  }
});

for (const { tag, name, invalid, corrected, textProp } of shareCases) {
  test(`an invalid ${tag} prop blocks sharing without losing another edit`, async () => {
    await checkPropSharing({ tag, name, invalid, corrected, textProp });
  });
}

async function checkPropSharing({ tag, name, invalid, corrected, textProp }) {
  const win = await renderPage(`components/aui-${tag}.html`);
  try {
    const preview = win.document.querySelector('[data-example-controls-panel]');
    const edit = (name, value) => {
      const input = preview.querySelector(`[name="${name}"]`);
      input.value = value;
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      return input;
    };
    edit(textProp, 'Review receipts');
    const field = edit(name, invalid);
    const share = preview.querySelector('[data-controls-share]');
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    share.click();
    assert.equal(win.location.hash, '');
    assert.ok(preview.querySelector('[data-controls-status]').textContent.includes(`Fix ${name}`));

    edit(name, corrected);
    assert.equal(field.getAttribute('aria-invalid'), null);
    share.click();
    const payload = new URLSearchParams(win.location.hash.slice(1)).get('play');
    assert.ok(payload);
    const { props } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    assert.equal(props[textProp], 'Review receipts');
    assert.deepEqual(props[name], field.tagName === 'TEXTAREA' ? JSON.parse(corrected) : corrected);
  } finally {
    await win.happyDOM.close();
  }
}

test('a changed StatTile can be shared with its personalization settings left unset', async () => {
  const win = await renderPage('components/aui-stat-tile.html');
  try {
    const preview = win.document.querySelector('[data-example-controls-panel]');
    const label = preview.querySelector('[name="label"]');
    label.value = 'Dispatch rate';
    label.dispatchEvent(new win.Event('input', { bubbles: true }));
    preview.querySelector('[data-controls-share]').click();
    const payload = new URLSearchParams(win.location.hash.slice(1)).get('play');
    assert.ok(payload, 'missing optional personalization must not block sharing');
    const { props } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    assert.equal(props.label, 'Dispatch rate');
    assert.equal('showTrend' in props, false);
    assert.equal('compactValue' in props, false);
  } finally {
    await win.happyDOM.close();
  }
});

test('the docs site lets people play with every component from the built catalog', () => {
  execFileSync(process.execPath, [join(here, 'build.mts')], { cwd: repoRoot, stdio: 'pipe' });
  const catalog = JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));

  const playground = readFileSync(join(dist, 'playground.html'), 'utf8');
  const modelJson = playground.match(/<script type="application\/json" data-playground-model>([\s\S]*?)<\/script>/);
  assert.ok(modelJson, 'playground embeds its model');
  const model = JSON.parse(modelJson[1].replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\u0026/g, '&'));
  assert.deepEqual(
    model.map(entry => [entry.name, entry.tagName]).sort(),
    catalog.components.map(component => [component.name, component.tagName]).sort(),
    'every catalog component is in the playground exactly once',
  );
  for (const entry of model) {
    assert.ok(Array.isArray(entry.controls) && entry.controls.length > 0, `${entry.name} has controls`);
    const state = entry.controls.find((c) => c.name === 'state');
    assert.ok(state && state.control === 'enum' && state.options.length >= 5, `${entry.name} exposes state as an enum control`);
    assert.ok(entry.variants.options.length >= 2, `${entry.name} exposes its catalog variants`);
  }
  const options = [...playground.matchAll(/<option value="([^"]+)">[^<]+ \(aui-[^<]+\)<\/option>/g)];
  assert.deepEqual(options.map(option => option[1]).sort(), model.map(entry => entry.name).sort());
  assert.match(playground, /data-playground-entry/);
  assert.match(playground, /data-example-controls/);

  const pages = readdirSync(join(dist, 'components')).filter((f) => f.endsWith('.html'));
  assert.equal(pages.length, catalog.components.length);
  for (const page of pages) {
    const html = readFileSync(join(dist, 'components', page), 'utf8');
    assert.match(html, /data-example-controls-panel/, `${page} has a play-with-it panel`);
    assert.match(html, /data-controls-share/, `${page} can share its state`);
  }

  /* Accessibility status: the per-component section and the site-wide summary
     are both projections of tools/guards/a11y-report.json, so every page must
     carry the section and the summary must account for every entry -- a page
     that quietly dropped its status would otherwise read as "no findings". */
  const a11yReport = JSON.parse(readFileSync(join(repoRoot, 'tools/guards/a11y-report.json'), 'utf8'));
  for (const page of pages) {
    const html = readFileSync(join(dist, 'components', page), 'utf8');
    assert.match(html, /id="accessibility-status"/, `${page} has an accessibility status section`);
    assert.match(html, /href="\.\.\/accessibility\.html"/, `${page} links to the accessibility summary`);
    assert.match(html, /href="\.\.\/\.\.\/docs\/components\/accessibility\.html"/, `${page} links to the accessibility guide`);
    assert.ok(html.includes(a11yReport.commit), `${page} names the commit its status was verified at`);
  }
  const a11yPage = readFileSync(join(dist, 'accessibility.html'), 'utf8');
  for (const component of catalog.components) {
    const row = a11yReport.entries[component.name];
    assert.ok(row, `${component.name} is in the accessibility report`);
    assert.ok(a11yPage.includes(`>${component.tagName}<`), `the summary lists ${component.tagName}`);
    assert.ok(a11yPage.includes(`href="components/${component.tagName}.html"`), `the summary links ${component.name}`);
  }
  for (const rule of a11yReport.browser.rules) assert.ok(a11yPage.includes(rule), `the summary names the browser-proven rule ${rule}`);
  assert.ok(a11yPage.includes(a11yReport.browser.spec), 'the summary names the spec that proves those rules');
  assert.ok(a11yPage.includes(a11yReport.commit), 'the summary names the last-verified commit');
  assert.match(readFileSync(join(dist, 'index.html'), 'utf8'), /href="accessibility\.html"/, 'the catalog index links the accessibility summary');

  const runtime = readFileSync(join(dist, 'assets', 'docs.js'), 'utf8');
  assert.match(runtime, /data-playground-host|playground/i, 'runtime bundles the playground wiring');
  assert.match(runtime, /data-stage-deck/, 'runtime bundles the stage deck (theme, brand, display mode, palette, density, text scale, accent)');
  assert.match(runtime, /data-stage="accent"/, 'the deck offers a tenant accent');
  assert.match(runtime, /--aui-color-primary-text/, 'the accent axis goes through the library\'s own personalization derivation (minified identifiers vary, the token name does not)');
  const index = readFileSync(join(dist, 'index.html'), 'utf8');
  assert.match(index, /<html lang="en" data-theme="system">/, 'pages follow the OS theme by default');
  assert.match(index, /data-theme-choice="system"/);
  assert.match(index, /data-theme-choice="truedark"/);
  assert.ok(existsSync(join(dist, 'assets', 'root.css')));
});

/**
 * The site is built out of the library it documents, and opens on it running.
 *
 * Both halves regressed silently before they were pinned. The shell was
 * bespoke CSS over native `<select>`, `<input type=search>` and `<button>` --
 * a component library whose own documentation re-implements its controls
 * proves nothing about the controls. And `index.html` opened on a 10,658px
 * scroll of 82 name-and-tag text cards with the first rendered component 830px
 * below the fold, so the page asserted "these compose into an agent surface"
 * and demonstrated nothing.
 *
 * Each assertion below names the falsifier in its message: what would have to
 * be true for it to go red.
 */
test('the landing page opens on a real composed surface, and the shell is built out of the library', () => {
  const index = readFileSync(join(dist, 'index.html'), 'utf8');
  const catalog = JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));
  const byName = new Map(catalog.components.map((component) => [component.name, component]));

  /* The hero. `data-compose` is the mount the runtime reads; the names are the
     scene the page claims. Red if the hero is deleted, renamed, or quietly
     reduced. ToolCallCard is the intended third and is absent on purpose --
     see the PR body: giving it a curated preview stales 36 visual baselines. */
  const compose = index.match(/data-compose="([^"]+)"/);
  assert.ok(compose, 'the landing page carries a composed hero mount');
  const composed = compose[1].split(',');
  assert.deepEqual(
    composed,
    ['Transcript', 'ApprovalCard'],
    'the hero composes the transcript and the approval it is waiting on',
  );
  for (const name of composed) {
    assert.ok(byName.has(name), `${name} is a catalog entry, so the hero can mount it`);
  }

  /* Derived, not typed out: the payload is each entry's own catalog preview,
     so a preview changed in the component changes the hero. Red if someone
     hand-writes hero content instead. */
  const payloadJson = index.match(/data-compose-props>([\s\S]*?)<\/script>/);
  assert.ok(payloadJson, 'the hero embeds its payload');
  const payload = JSON.parse(
    payloadJson[1].replace(/\\u003c/g, '<').replace(/\\u003e/g, '>').replace(/\\u0026/g, '&'),
  );
  for (const name of composed) {
    const props = payload[name];
    assert.ok(props && Object.keys(props).length > 0, `${name} arrives with a payload`);
    // `previewPayload()` fills an entry with no curated `preview` from its Zod
    // schema, which yields the literal string "sample" for every string field.
    // A hero built out of three "sample"s renders, passes every structural
    // check, and is worthless -- so the falsifier is the filler itself.
    assert.ok(
      !JSON.stringify(props).includes('"sample"'),
      `${name}'s hero payload is a curated preview, not schema-derived filler`,
    );
  }

  /* The shell's own controls. Counting is the point: an assertion that the
     string `aui-button` appears somewhere would pass on a code sample. */
  for (const tag of ['aui-button', 'aui-text-input', 'aui-badge', 'aui-eyebrow']) {
    assert.ok(
      new RegExp(`<${tag}[\\s>]`).test(index),
      `the shell uses <${tag}> rather than re-implementing it`,
    );
  }

  const heroActions = index.match(/<div class="hero-actions">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(heroActions, 'the catalog hero has navigation');
  assert.deepEqual(
    [...heroActions.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>[^<]+<\/a>/g)].map((match) => match[1]),
    ['#catalog', 'playground.html'],
    'the catalog destinations are direct links with one keyboard stop each',
  );
  assert.match(index, /<aui-button\b[^>]*\bdata-clear-filter\b/);

  /* One FILTER, one SEARCH — two affordances for two jobs, down from three for
     two. The page used to carry `#index-search` beside the sidebar filter and
     the command palette. Red if a second filter returns. */
  const searchFields = index.match(/<input[^>]+type="search"/g) ?? [];
  assert.equal(
    searchFields.length,
    1,
    `exactly one native search input on the page (the palette's); found ${searchFields.length}`,
  );
  assert.ok(!index.includes('id="index-search"'), 'the index-page search field is gone');
  assert.match(
    index,
    /data-search="nav,index"/,
    'the one sidebar field filters both the nav and the catalog grid',
  );

  /* The filter has to actually hide what it marks hidden.
     `client/runtime.ts` sets `target.hidden = !hit`, which the UA stylesheet
     turns into `display: none` -- and any author `display` beats it. `.card`
     sets `display: grid`, so typing into the filter dropped the sidebar from
     82 rows to 7 while 30 catalog cards kept painting and the status line read
     "14 of 164". The runtime was right and the cascade was wrong, so the guard
     belongs on the cascade: this is the rule that makes the attribute win.
     Behavioural proof, which a static read cannot make, is on the PR: typing
     `approval` now leaves 7 nav rows and 7 cards, with category counts summing
     to 7. */
  const css = readFileSync(join(dist, 'assets', 'docs.css'), 'utf8');
  assert.ok(
    /\[hidden\]\s*\{[^}]*display:\s*none\s*!important/.test(css),
    'the hidden attribute beats any author display rule, so the filter can hide a card',
  );

  /* And the counts beside a filtered list must be the filtered counts. */
  assert.match(
    index,
    /data-search-count="/,
    'category counts name the group they count, so they can be recomputed under a filter',
  );

  /* Including the SIDEBAR's, which is the control that hosts the filter field.
     Its group badges published the catalog total under a filter -- "Agent
     surfaces 17" over two rows, "Forms and input 13" over five -- one DOM
     level from the box being typed into, and this PR rewrote that exact line
     without carrying the attribute across.

     The recompute loop resolves the attribute's value with `getElementById`,
     so each id is asserted to EXIST on the page: an attribute naming an id
     nothing answers to is skipped by that loop, silently, and would leave the
     badge stale while this assertion passed. Asserted on a COMPONENT page, not
     the index, because the sidebar ships on all 82 of those and the index's
     own section ids do not. */
  const componentPage = readFileSync(join(dist, 'components', 'aui-approval-card.html'), 'utf8');
  const navCounts = [...componentPage.matchAll(/<aui-badge class="nav-count" data-search-count="([^"]+)"/g)]
    .map((match) => match[1]);
  assert.equal(navCounts.length, 7, 'every sidebar category badge names the group it counts');
  for (const id of navCounts) {
    assert.ok(
      componentPage.includes(`<details class="nav-group" id="${id}"`),
      `the sidebar group ${id} carries the id its badge names, so the recompute can reach it`,
    );
  }

  assert.match(
    index,
    /<button\b[^>]+aria-label="Search this site"[^>]+aria-controls="site-palette"/,
    'the search trigger and its target share the document tree',
  );
  assert.match(index, /<dialog\b[^>]+id="site-palette"/);
  assert.match(
    index,
    /<button\b[^>]+aria-controls="docs-sidebar"[^>]+aria-expanded="false"[^>]+data-sidebar-toggle/,
    'the mobile menu exposes the initial collapsed state and points to the sidebar',
  );

  /* Every page mounts through chunks the shell resolves from the document, so
     a shell control that is not resolvable would ship inert on every page. */
  const runtime = readFileSync(join(dist, 'assets', 'docs.js'), 'utf8');
  assert.match(runtime, /data-compose/, 'the bundle knows how to resolve a composed mount');
  assert.match(runtime, /aui-text-input/, 'the bundle can resolve a tag used only in the shell');
});

/**
 * The catalog shows components, and the layout primitives draw themselves.
 *
 * Measured on the built site before this existed: of 82 component pages, 26
 * rendered the docs' own placeholder prose and 12 of those rendered nothing
 * else, because a layout primitive's whole behaviour is what it does to its
 * children. `aui-resize-handle` painted zero boxes larger than 4x4 — it is a
 * 5px seam with `align-self: stretch`, so alone in a container it has no
 * height. And the index was 82 cards of name, tag, one sentence and three
 * counts, on the one page where a reader is choosing WHICH component.
 */
test('the catalog index carries a rendered miniature per component, inert and lazy', () => {
  const index = readFileSync(join(dist, 'index.html'), 'utf8');
  const catalog = JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));

  const minis: readonly string[] = index.match(/<span class="card-mini"[^>]*>/g) ?? [];
  assert.equal(
    minis.length,
    catalog.components.length,
    `one miniature per catalog entry; found ${minis.length} for ${catalog.components.length} components`,
  );

  /* Every one of them is a picture inside a link. Without both attributes the
     page puts 82 components' worth of controls into the tab order and
     announces a second copy of every label. Proven live by a Tab sweep — 220
     stops, 0 inside a miniature — and pinned structurally here. */
  assert.equal(minis.filter((tag) => tag.includes(' inert')).length, minis.length, 'every miniature is inert');
  assert.equal(
    minis.filter((tag) => tag.includes('aria-hidden="true"')).length,
    minis.length,
    'every miniature is hidden from the accessibility tree',
  );
  assert.equal(
    minis.filter((tag) => tag.includes('data-mini')).length,
    minis.length,
    'every miniature is marked lazy, so opening the index does not mount 82 components',
  );

  /* The payload is the entry's own preview, like every other mount on the
     site. Red if someone hand-writes card art. */
  for (const component of catalog.components) {
    assert.ok(
      index.includes(`data-entry="${component.name}"`),
      `${component.name} has a miniature mount`,
    );
  }

  /* A preview payload's relative image resolves against the PAGE, so every
     directory that mounts a preview needs the asset beside it. The index
     became such a directory the moment its cards started rendering
     components: measured before the copier learned about it, two
     `404 /avatar-preview.png`. The build's own #100 assertion stayed green
     throughout, because it ranged over `components/` alone — a guard over one
     of two callers is a guard over neither. */
  for (const asset of readdirSync(join(repoRoot, 'tools/preview-assets'))) {
    assert.ok(
      existsSync(join(dist, asset)),
      `${asset} sits beside index.html, where the catalog miniatures resolve it`,
    );
    assert.ok(
      existsSync(join(dist, 'components', asset)),
      `${asset} sits beside the component pages`,
    );
  }

  const runtime = readFileSync(join(dist, 'assets', 'docs.js'), 'utf8');
  /* Both mechanisms, because either alone is a defect. Intersection alone
     mounted 16 of 82 under a scripted scroll: the observer reports the state
     it finds at delivery time, not every transition, so a fast scroll leaves
     blank frames that never fill. The backfill is what makes the page end
     complete. */
  assert.match(runtime, /IntersectionObserver/, 'miniatures mount on intersection');
  assert.match(runtime, /miniatures/, 'the page publishes a miniature progress count separate from data-ready');

  /* The idle backfill is deliberately NOT asserted here, and that is a finding
     rather than an omission. Two candidate assertions were written and both
     failed their positive control:
       - `/requestIdleCallback/` matched with the backfill disabled, because
         the global still appears in the branch esbuild kept.
       - `/backfill/` never matched at all: esbuild minifies local identifiers,
         so the shipped bundle contains the string zero times.
     A minified bundle carries globals and string literals, not the names of
     the functions that make it correct — so this file cannot tell a present
     backfill from an absent one, and an assertion that cannot fail is worse
     than none. The backfill's proof is behavioural and lives on the PR: drive
     the page with a scripted scroll and read `data-miniatures`. Intersection
     alone reached 16/82 with zero errors; with the backfill, 82/82 and no
     empty frame. */
});

test('a layout primitive draws the layout it performs, and the seam has two panes', () => {
  const runtime = readFileSync(join(dist, 'assets', 'docs.js'), 'utf8');

  /* The nine primitives whose demo cell counts are chosen per component: a
     Center with six cells centres nothing visible, a Wrap with two never
     wraps. Assert the table exists with all nine, not that some string is
     present somewhere. */
  for (const name of [
    'AspectRatio', 'Box', 'Center', 'Container', 'Flex', 'Grid', 'SimpleGrid', 'Stack', 'Wrap',
  ]) {
    assert.ok(runtime.includes(name), `${name} has a demo payload in the shipped bundle`);
  }
  assert.match(runtime, /demo-cell/, 'the demo cells are real elements, not prose');
  assert.match(runtime, /demo-resize-rig/, 'ResizeHandle is framed between two panes');
  assert.match(runtime, /demo-tooltip-anchor/, 'Tooltip is given a trigger worth pointing at');

  const css = readFileSync(join(dist, 'assets', 'docs.css'), 'utf8');
  // Literal declarations, not a word-boundary regex: an earlier revision of
  // this line used `\b`, which the toolchain turned into a literal BACKSPACE
  // (0x08) -- a pattern no stylesheet can ever contain, so the assertion could
  // only ever be false. It failed loudly here; the same mistake in a check
  // that greps for a DEFECT would have reported a permanent all-clear.
  assert.ok(css.includes('.demo-cell {'), 'the demo cells are styled');
  assert.ok(css.includes('.card-mini {'), 'the miniature frame is styled');
});

test('every container component is given the thing it exists to hold', () => {
  const runtime = readFileSync(join(dist, 'assets', 'docs.js'), 'utf8');

  /* Fourteen component pages rendered the docs' own fallback sentence as their
     entire specimen -- measured on the built site, not taken from the audit,
     which named 15. They are exactly the components whose contract is to frame
     host content, so the fallback lands on them and on nothing else.

     Asserted through STRING LITERALS, which esbuild preserves. An earlier
     assertion in this suite matched on an identifier and could never fail,
     because esbuild renames locals: `backfill` occurs zero times in the
     bundle. A demo deleted from the table takes its sentence with it, so each
     line below has a real falsifier. */
  const SPECIMENS = [
    ['ActionCard', 'Delete the archived'],
    ['ApprovalCard', 'Changed before approval'],
    ['AgentForm', 'Workspace name'],
    ['AppHost', '3 receipts awaiting review.'],
    ['ArtifactPreview', 'quarterly-summary.md'],
    ['Callout', 'the September export'],
    ['Card', 'Enterprise plan, 41 seats'],
    ['Dialog', 'April dispatch review'],
    ['Drawer', 'All customers'],
    ['Field', 'alex.example.com'],
    ['Flow', 'Connect your workspace'],
    ['Popover', 'Everyone'],
    ['PromptComposer', 'pricing-2026.xlsx'],
    ['Tabs', 'The panel for the selected tab'],
    ['TextInput', '.aui.app'],
  ];
  for (const [name, specimen] of SPECIMENS) {
    assert.ok(runtime.includes(specimen), `${name} ships a specimen, not the fallback sentence`);
  }
  assert.equal(SPECIMENS.length, 15, 'the set is the fourteen measured pages plus ApprovalCards two unrendered slots');

  /* The `send-glyph` slot is named for a glyph, and the specimen is DRAWN. A
     Unicode arrow there would document, on a page a reader copies from, the
     habit audit finding 5 exists to end. */
  assert.match(runtime, /send-glyph/, 'PromptComposer fills the slot its own prose describes');
  assert.ok(runtime.includes('M2.5 8h10M8.5 3.5 13 8l-4.5 4.5'), 'the send glyph is an SVG path, not a typed character');

  const css = readFileSync(join(dist, 'assets', 'docs.css'), 'utf8');
  assert.ok(css.includes('.demo-field {'), 'the host-owned fields are styled as the docs own');
  assert.ok(css.includes('.demo-affix {'), 'the input adornments are styled');

  /* Four components (AppHost, ArtifactPreview, PageHeader, TextInput) declare
     no default `<slot>`, so the default-slot specimen the docs project into
     every entry went in, was never assigned and never rendered -- invisible
     docs prose in the light DOM of a shipped example, and the markup a reader
     copying that example would copy. A full-DOM sweep of all 82 pages found it
     on 5 pages, 10 or 20 times each; after the cleanup, 0 on 0.

     Asserted against the SOURCE, not the bundle: esbuild renames locals, so an
     assertion on the function's name in `docs.js` could never fail. This one
     can -- deleting either call site fails it. */
  const source = readFileSync(join(repoRoot, 'docs-site/client/runtime.ts'), 'utf8');
  assert.equal(
    (source.match(/(?<!function )dropOrphanedSlotDemos\(mounted\);/g) ?? []).length,
    2,
    'both mount paths -- the composed scene and the component page -- take back what the component had nowhere to put',
  );
  assert.ok(
    source.includes('if (root.childElementCount === 0) return;'),
    'the cleanup asks the shadow root whether it RENDERED, not whether it has slots: a state that legitimately renders none would otherwise keep its orphan forever',
  );
});

test('the tooltip example leaves visibility and dismissal to the component', async () => {
  const win = await renderPage('components/aui-tooltip.html');
  try {
    const example = win.document.querySelector('[data-example][data-preview-first]');
    const tooltip = example.querySelector('[data-example-stage] aui-tooltip');
    const trigger = tooltip.shadowRoot.querySelector('[part=trigger]');
    const bubble = tooltip.shadowRoot.querySelector('[part=bubble]');
    assert.match(tooltip.textContent, /Private workspace/);
    assert.equal(trigger.tabIndex, 0);
    assert.equal(trigger.getAttribute('aria-describedby'), bubble.id);
    assert.equal(example.hasAttribute('data-anchored-open'), false);
    const css = readFileSync(join(dist, 'assets', 'docs.css'), 'utf8');
    assert.doesNotMatch(css, /aui-tooltip::part\(bubble\)/);
  } finally {
    await win.close();
  }
});

test('a preview gap fails the build instead of printing', () => {
  const build = readFileSync(join(repoRoot, 'docs-site/build.mts'), 'utf8');
  assert.match(build, /assertCuratedPreviews\(model\.gaps\)/, 'the build calls the gate');
});

const sharedRecipe = {
  author: 'octocat',
  recipe: {
    name: 'ship-check', title: 'Ship <b>check</b>', summary: '</script><img src=x onerror=alert(1)>', whenToUse: ['Use "before" a release & after.'],
    root: {
      component: 'Stack', props: { state: 'ready' }, children: [
        { component: 'Badge', props: { label: '</script><i>Ready</i>', state: 'ready', innerHTML: '<img src=x onerror=alert(1)>', onclick: 'alert(1)' } },
      ],
    },
  },
};
const publishedComponents = () => JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));

test('the community page is in the navigation and lists what the build published', () => {
  ensureBuilt();
  const html = readFileSync(join(dist, 'community.html'), 'utf8');
  const published = JSON.parse(readFileSync(join(repoRoot, 'packages/studio/dist/community.json'), 'utf8'));
  assert.equal([...html.matchAll(/<h2 id="recipe-/g)].length, published.length);
  assert.match(html, /<h2 id="share-a-recipe">/);
  assert.match(html, /<a href="\.\.\/catalog\/community\.html" aria-current="page">Community<\/a>/);
  assert.match(readFileSync(join(dist, 'index.html'), 'utf8'), /<a href="community\.html">/);
});

test('the community page says how to share the first recipe while there is none', () => {
  const { body, toc } = communityPage([], publishedComponents());
  assert.match(body, /Nobody has shared a recipe yet/);
  assert.match(body, /<strong>Share with the community<\/strong>/);
  assert.deepEqual(toc.map(({ text }) => text), ['Share the first recipe']);
});

test('contributed text reaches the community page as text, with a link to its author', () => {
  const { body, toc } = communityPage([sharedRecipe], publishedComponents());
  assert.match(body, /<h2 id="recipe-ship-check">Ship &lt;b&gt;check&lt;\/b&gt;<\/h2>/);
  assert.match(body, /<p>&lt;\/script&gt;&lt;img src=x onerror=alert\(1\)&gt;<\/p>/);
  assert.match(body, /<li>Use &quot;before&quot; a release &amp; after\.<\/li>/);
  assert.match(body, /By <a href="https:\/\/github\.com\/octocat">octocat<\/a>/);
  assert.doesNotMatch(body, /<img|<b>|<i>|innerHTML|onclick/);
  assert.equal(body.match(/<\/script/g).length, 1);
  assert.deepEqual(toc.map(({ id }) => id), ['recipe-ship-check', 'share-a-recipe']);
});

test('a community recipe is previewed in its own theme', () => {
  const themed = { ...sharedRecipe, recipe: { ...sharedRecipe.recipe, theme: { base: 'dark', tokens: { '--aui-font-sans': '"Inter", sans-serif' } } } };
  const { body } = communityPage([themed], publishedComponents());
  assert.match(body, /<div class="example-stage" data-example-stage data-theme="dark" style="--aui-font-sans: &quot;Inter&quot;, sans-serif;"><\/div>/);
});

test('a community recipe is previewed with the real components', async () => {
  ensureBuilt();
  const page = join(dist, 'community-sample.html');
  const { body, toc } = communityPage([sharedRecipe], publishedComponents());
  writeFileSync(page, pageShell({
    title: 'Sample', href: 'community-sample.html', siteRoot: '../', section: 'community', body, toc, nav: [], searchIndex: [],
    site: { packageVersion: '0', schemaVersion: '1', catalogId: 'x' },
  }));
  try {
    const win = await renderPage('community-sample.html');
    try {
      for (let turn = 0; turn < 100 && win.document.body.dataset.miniatures !== '1/1'; turn += 1) await new Promise((resolve) => setTimeout(resolve, 20));
      const badge = win.document.querySelector('[data-recipe] aui-surface-shell > aui-stack > aui-badge');
      assert.equal(badge.label, '</script><i>Ready</i>');
      assert.match(badge.shadowRoot.textContent, /<i>Ready<\/i>/);
      assert.equal(badge.children.length, 0);
      assert.ok(win.document.querySelector('[data-recipe]').hasAttribute('inert'));
    } finally {
      await win.close();
    }
  } finally {
    rmSync(page, { force: true });
  }
});

test('the dojo renders in the product brand, not a palette no surface ships', () => {
  /* root.css:369-370 says of the bare `:root` palette: "a #060b14 ground under
     a #3dd6d0 teal, which no WagonWorks surface renders". Without `data-theme`
     on <html> the whole workbench chrome resolved exactly that, while its own
     header printed "system -> light".

     Asserted against the GENERATOR, not `tools/dojo/dist/index.html`. Nothing
     in CI builds the dojo -- `smoke:dojo` exists in package.json and appears in
     no workflow -- so an artifact-shaped assertion guarded by `existsSync`
     would pass by never running, which is the same silence as no test at all.
     The generator is always on disk, so this can always fail. */
  const generator = readFileSync(join(repoRoot, 'tools/dojo/build.mts'), 'utf8');
  assert.match(
    generator,
    /<html lang="en" data-theme="system">/,
    'the dojo chrome follows the resolved theme, as every docs page does',
  );

  // When a local `pnpm docs:dojo` HAS run, hold the emitted page to the same
  // line. Absent, the generator assertion above already carries the claim.
  const dojoHtml = join(repoRoot, 'tools/dojo/dist/index.html');
  if (existsSync(dojoHtml)) {
    assert.match(
      readFileSync(dojoHtml, 'utf8'),
      /<html lang="en" data-theme="system">/,
      'the built dojo page carries what the generator promises',
    );
  }
});

test('working example links resolve to generated recipes in HTML and Markdown', () => {
  const sourceRel = 'docs/components/working-examples.md';
  const pageHref = 'docs/components/working-examples.html';
  const source = readFileSync(join(repoRoot, sourceRel), 'utf8');
  const { html } = renderMarkdown(source, sourceRel, pageHref);
  const markdown = rewriteMarkdownLinks(source, sourceRel, pageHref);
  for (const route of ['decision-inbox', 'conversation-handoff', 'conversation-review', 'conversation-media', 'workspace-review', 'discovery-intake', 'discovery-live', 'discovery-meetings', 'artifact-workbench', 'editorial-queue', 'agent-run-workspace', 'agent-run-setup', 'service-health', 'device-dashboard']) {
    const href = `../../catalog/${route}/index.html`;
    assert.ok(html.includes(`href="${href}"`), `Working examples HTML links to ${route}`);
    assert.ok(markdown.includes(`](${href})`), `Working examples Markdown links to ${route}`);
  }
});

test('the artifact workbench rejects an edit to a stale range or revision', () => {
  const initial = openWorkingCopy('shift-report', 'paragraph-1', { text: 'Initial' });
  const context = workingContext(initial);
  const moved = selectWorkingRange(initial, 'paragraph-2');
  assert.equal(proposeWorkingEdit(moved, context, { text: 'Wrong range' }), moved);

  const proposed = proposeWorkingEdit(initial, context, { text: 'Reviewed' });
  assert.ok(proposed.pending);
  const newer = receiveWorkingRevision(proposed, { text: 'New source' });
  assert.equal(acceptWorkingEdit(newer, proposed.pending), newer);
  assert.equal(newer.accepted.content.text, 'New source');

  const current = discardWorkingEdit(newer);
  assert.equal(workingContext(current).baseVersion, 'draft-2');
  assert.deepEqual(current.accepted.content, { text: 'New source' });
  const retry = proposeWorkingEdit(current, workingContext(current), { text: 'Reviewed again' });
  assert.ok(retry.pending);
  const approved = acceptWorkingEdit(retry, retry.pending);
  assert.equal(workingContext(approved).baseVersion, 'draft-3');
  assert.deepEqual(approved.accepted.content, { text: 'Reviewed again' });
  assert.equal(approved.pending, undefined);
});

test('program site renders every Markdown page, deterministically, with rewritten links', () => {
  build();
  const first = treeHash();
  build();
  assert.equal(treeHash(), first, 'two builds must be byte-identical');

  const pages = JSON.parse(readFileSync(join(outDir, 'pages.json'), 'utf8'));
  const internal = join(repoRoot, 'docs', 'superpowers');
  const mdFiles = walk(join(repoRoot, 'docs')).filter((f) => f.endsWith('.md') && !f.startsWith(internal)).length + 4;
  assert.equal(pages.length, mdFiles, 'every public Markdown page under docs/ plus README, SUPPORT, UPGRADING and THIRD-PARTY-NOTICES is rendered');
  assert.ok(!existsSync(join(outDir, 'program')), 'internal plans, specs and sprint status are not published');
  assert.ok(!existsSync(join(outDir, 'status.html')), 'no legacy sprint-status redirect');
  for (const route of ['docs/index.html', 'docs/components/index.html', 'docs/components/catalog.html', 'docs/mcp-apps/quick-start.html', 'reference/support.html', 'reference/upgrading.html', 'reference/readme.html', 'reference/third-party-notices.html']) {
    assert.ok(existsSync(join(outDir, route)), `${route} exists at its place in the site map`);
  }
  assert.ok(!existsSync(join(outDir, 'playground.html')), 'no other flat legacy pages at the root');
  for (const page of pages) assert.ok(existsSync(join(outDir, page.href)), `${page.href} exists`);

  for (const file of walk(outDir).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    // A `.md` href is legitimate only when it is a Markdown twin that exists
    // beside its page; a raw repository path would fail the link checker.
    assert.ok(!html.includes(repoRoot) && !html.includes(outDir), `${file} carries no machine-absolute path from the build`);
  }

  const index = readFileSync(join(outDir, 'index.html'), 'utf8');
  assert.match(index, /class="hero"/, 'landing has a hero');
  assert.match(index, /class="card-grid"/, 'landing has explore cards');
  assert.doesNotMatch(index, /program\//, 'landing links nothing under program/');
  assert.match(index, /data-theme-select/, 'compact theme select for narrow screens');
  const readme = readFileSync(join(outDir, 'reference', 'readme.html'), 'utf8');
  assert.match(readme, /class="primary-nav"/, 'every page carries the section nav');
  const catalogDoc = readFileSync(join(outDir, 'docs', 'components', 'catalog.html'), 'utf8');
  assert.match(catalogDoc, /href="\.\.\/\.\.\/assets\/docs\.css"/, 'nested pages resolve assets relative to their depth');
  assert.match(catalogDoc, /href="events-and-parts\.html"/, 'sibling document links stay relative');
  const workingExamples = readFileSync(join(outDir, 'docs', 'components', 'working-examples.html'), 'utf8');
  assert.match(workingExamples, /href="\.\.\/\.\.\/catalog\/recipes\/index\.html"/);
  const mcpGuide = readFileSync(join(outDir, 'docs', 'mcp-apps', 'review-workspace.html'), 'utf8');
  assert.match(mcpGuide, /href="\.\.\/\.\.\/catalog\/mcp-library\/index\.html"/);
  assert.match(catalogDoc, /href="\.\.\/\.\.\/catalog\/index\.html"/, 'section nav reaches the catalog from a nested page');
  const embeddedIndex = JSON.parse(catalogDoc.match(/id="docs-index-data"[^>]*>([^<]+)<\/script>/)[1]);
  const accessibilityPage = embeddedIndex.find((entry) => entry.name === 'docs/components/accessibility.html');
  assert.match(accessibilityPage?.description ?? '', /accessibility/i, 'the embedded index can find the Accessibility link');
  assert.match(catalogDoc, /data-search-item="docs\/components\/accessibility\.html"/, 'the sidebar uses the same key as the index');
  assert.match(readme, /class="prose prose-doc"/, 'markdown pages render inside the prose styles');
  const alert = renderMarkdown('> [!IMPORTANT]\n> A callout.\n', 'README.md', 'reference/readme.html');
  assert.match(alert.html, /note-callout note-important/, 'GFM alerts become callouts');
  assert.match(index, /href="catalog\/index\.html"/);
  assert.ok(existsSync(join(outDir, '.nojekyll')));

  // Diagrams: Mermaid fences become figures, generated pages carry their own,
  // every such page loads the site-hosted renderer, and the build ships it.
  const states = readFileSync(join(outDir, 'docs', 'components', 'states.html'), 'utf8');
  assert.match(states, /<figure class="diagram" data-diagram><pre class="mermaid"[^>]*>stateDiagram-v2/, 'a mermaid fence renders as a diagram figure');
  assert.doesNotMatch(states, /class="language-mermaid"/, 'a mermaid fence is not a plain code block');
  assert.match(states, /assets\/mermaid\/mermaid\.esm\.min\.mjs/, 'a page with a diagram loads the renderer');
  assert.match(states, /aui-theme-change/, 'diagrams re-render on theme change');
  assert.doesNotMatch(readFileSync(join(outDir, 'docs', 'components', 'bundle-budget.html'), 'utf8'), /mermaid\.esm/, 'a page without a diagram does not load the renderer');
  assert.match(index, /<figure class="kit-map"[^>]*>[\s\S]*Define once[\s\S]*Build from the catalog[\s\S]*Connect the host/, 'landing explains how the library fits without a script');
  assert.ok(existsSync(join(outDir, 'assets', 'mermaid', 'mermaid.esm.min.mjs')), 'the Mermaid module ships with the site');
  assert.ok(readdirSync(join(outDir, 'assets', 'mermaid', 'chunks', 'mermaid.esm.min')).length > 50, 'its lazy chunks ship too');

  // Agent surfaces: every page has a Markdown twin and says so, llms.txt
  // indexes them all, the machine surfaces carry verifiable hashes.
  const llms = readFileSync(join(outDir, 'llms.txt'), 'utf8');
  assert.match(llms, /^# Agent UI Kit\n\n> /, 'llms.txt opens with the title and summary blockquote');
  for (const page of pages) {
    const md = join(outDir, page.href.replace(/\.html$/, '.md'));
    assert.ok(existsSync(md), `${page.href} has a Markdown twin`);
    assert.ok(llms.includes(`/${page.href.replace(/\.html$/, '.md')})`), `llms.txt lists ${page.href}`);
    const html = readFileSync(join(outDir, page.href), 'utf8');
    assert.match(html, /<link rel="alternate" type="text\/markdown" href="[^"]+\.md"/, `${page.href} declares its Markdown twin`);
  }
  for (const generated of ['index.md']) assert.ok(existsSync(join(outDir, generated)), `${generated} exists`);
  const agentsMd = readFileSync(join(outDir, 'docs', 'agents', 'index.md'), 'utf8');
  assert.match(agentsMd, /\]\(\.\.\/components\/catalog\.md\)/, 'Markdown twins link to sibling twins, not to .html');
  const catalogJson = JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));
  for (const c of catalogJson.components) {
    assert.ok(existsSync(join(dist, 'components', `${c.tagName}.md`)), `${c.tagName} has a Markdown twin`);
    assert.ok(llms.includes(`/catalog/components/${c.tagName}.md)`), `llms.txt lists ${c.tagName}`);
  }
  const componentHtml = readFileSync(join(dist, 'components', `${catalogJson.components[0].tagName}.html`), 'utf8');
  assert.match(componentHtml, /<link rel="alternate" type="text\/markdown" href="aui-[a-z-]+\.md"/, 'component pages declare their Markdown twin');
  const componentMd = readFileSync(join(dist, 'components', 'aui-tool-call-card.md'), 'utf8');
  assert.match(componentMd, /^# ToolCallCard \(`aui-tool-call-card`\)/, 'component Markdown opens with name and tag');
  assert.match(componentMd, /## Properties\n\n\| Property \| Attribute/, 'component Markdown tabulates properties');
  assert.match(componentMd, /- \*\*Use it when:\*\*/, 'component Markdown carries the selection metadata');
  const full = readFileSync(join(outDir, 'llms-full.txt'), 'utf8');
  assert.ok(full.includes('# ToolCallCard (`aui-tool-call-card`)') && full.includes('# For coding agents'), 'llms-full.txt concatenates component and docs twins');
  const machine = JSON.parse(readFileSync(join(dist, 'machine', 'index.json'), 'utf8'));
  assert.ok(machine.files.some((f) => f.path === 'machine/catalog.json'), 'machine index lists catalog.json');
  for (const f of machine.files) {
    const bytes = readFileSync(join(dist, f.path));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), f.sha256, `${f.path} hash matches the index`);
  }
  assert.ok(existsSync(join(outDir, 'sitemap.xml')) && existsSync(join(outDir, 'robots.txt')) && existsSync(join(outDir, 'search-index.json')));
  const search = JSON.parse(readFileSync(join(outDir, 'search-index.json'), 'utf8'));
  const unreadDot = search.find((entry) => entry.href === 'catalog/components/aui-unread-dot.html');
  assert.match(unreadDot.keywords, /Unread presence/);
  for (const name of ['gate', 'packages', 'pages', 'publish', 'visibility-audit']) {
    const b = JSON.parse(readFileSync(join(outDir, 'badges', `${name}.json`), 'utf8'));
    assert.equal(b.schemaVersion, 1, `${name} badge uses the shields endpoint schema`);
    assert.ok(b.label && b.message && b.color, `${name} badge is complete`);
  }

  // Wayfinding: every component sits in exactly one category on the index,
  // every component page carries breadcrumbs and a pager, every page has
  // the palette, and llms.txt groups components the same way.
  const categories = JSON.parse(readFileSync(join(dist, 'categories.json'), 'utf8'));
  const placed = categories.flatMap((c) => c.components);
  assert.equal(placed.length, catalogJson.components.length, 'every component is categorized');
  assert.equal(new Set(placed).size, placed.length, 'no component is in two categories');
  const catalogIndex = readFileSync(join(dist, 'index.html'), 'utf8');
  for (const c of categories) assert.match(catalogIndex, new RegExp(`<section class="category" id="${c.id}"`), `index has a ${c.id} section`);
  assert.match(catalogIndex, /class="category-strip"/, 'index has the category strip');
  const dialogPage = readFileSync(join(dist, 'components', 'aui-dialog.html'), 'utf8');
  assert.match(dialogPage, /class="breadcrumbs"[\s\S]*Overlays/, 'component page breadcrumbs name the category');
  assert.match(dialogPage, /class="pager"[\s\S]*rel="next"[\s\S]*aui-drawer\.html/, 'component page pager links the next sibling');
  // `open` is matched as an attribute among others, not pinned to a position:
  // the group now also carries the `id` its badge names, and an assertion
  // keyed to attribute ORDER fails on a change that does not touch its claim.
  assert.match(
    dialogPage,
    /<details class="nav-group"(?=[^>]* open[ >])[^>]*>\s*<summary>Overlays/,
    'the current category is open in the sidebar',
  );
  // Collapsed is the ABSENCE of `open`, asserted as such rather than by the
  // attribute that used to sit next to it.
  assert.match(
    dialogPage,
    /<details class="nav-group"(?![^>]* open[ >])[^>]*>\s*<summary>Layout/,
    'other categories start collapsed',
  );
  for (const page of [index, readme, dialogPage]) assert.match(page, /id="site-palette"[\s\S]*data-palette-input/, 'the palette is on every page');
  assert.match(llms, /## Components: Agent surfaces/, 'llms.txt groups components by category');
  assert.match(readFileSync(join(outDir, 'robots.txt'), 'utf8'), /llms\.txt/);
});

test('every internal link on the assembled site resolves to a file', () => {
  ensureBuilt();
  const referencePages = walk(dist).filter(file => file.endsWith('.html'));
  // The assembled site includes showcase routes in addition to reference pages.
  execFileSync(process.execPath, [join(here, 'build.mts'), '--showcase'], { cwd: repoRoot, stdio: 'pipe' });
  const site = { root: outDir, catalog: dist };
  const resolveTarget = (fromFile, href) => {
    const clean = href.split('#')[0].split('?')[0];
    if (!clean) return null;
    const fromDir = dirname(fromFile);
    const abs = join(fromDir, clean);
    // `join` yields the platform separator, and the `catalog/` prefix test
    // below is written in POSIX. On Windows the relative path comes back as
    // `catalog\\index.html`, `startsWith('catalog/')` is false, the
    // catalog redirect never fires, and every link into the catalog tree is
    // reported broken -- 20 of them, on a site that is entirely correct.
    // Green on Linux CI, red on every Windows checkout: three lanes lost time
    // to it in one day, each reasonably reading it as a real defect.
    const relToRoot = abs.startsWith(site.root)
      ? abs.slice(site.root.length + 1).split('\\').join('/')
      : null;
    if (relToRoot === null) return { ok: false, target: abs };
    if (relToRoot.startsWith('catalog/')) {
      const inCatalog = join(site.catalog, relToRoot.slice('catalog/'.length), clean.endsWith('/') ? 'index.html' : '');
      return { ok: existsSync(inCatalog), target: inCatalog };
    }
    return { ok: existsSync(abs), target: abs };
  };
  const broken = [];
  for (const file of walk(outDir).filter((f) => f.endsWith('.html'))) {
    const html = readFileSync(file, 'utf8');
    for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const href = m[1];
      if (/^(?:https?:|mailto:|#|data:)/.test(href)) continue;
      const r = resolveTarget(file, href);
      if (r && !r.ok) broken.push(`${file.slice(outDir.length + 1)} -> ${href}`);
    }
  }
  assert.deepEqual(broken.slice(0, 20), [], `${broken.length} broken internal link(s)`);
  // The catalog tree links back up into the site root through the primary nav.
  for (const file of referencePages) {
    const html = readFileSync(file, 'utf8');
    const up = [...html.matchAll(/href="((?:\.\.\/)+)(index|docs\/index)\.html"/g)];
    assert.ok(up.length > 0, `${file.slice(dist.length + 1)} carries section links back to the site root`);
    for (const m of up) {
      const abs = join(dirname(file), m[1], `${m[2]}.html`);
      // A link that stays inside dist is the catalog's own page; one that climbs
      // above dist reaches the site root, which is docs-site/dist-program once
      // the catalog is mounted under catalog/.
      // `sep`, not '/': `join` produced `abs` with the platform separator, so a
      // hardcoded '/' makes this false for EVERY path on Windows and sends the
      // catalog's own pages down the climb-above-dist branch.
      const target = abs.startsWith(dist + sep) ? abs : abs.replace(join(dist, '..'), outDir);
      assert.ok(existsSync(target), `${file.slice(dist.length + 1)} -> ${m[0]} resolves once the catalog is mounted under catalog/`);
    }
  }
});

test('vercel.json scopes the frame-deny policy so it never reaches the dojo control page or its future widget-frame path, and gives the docs shell its own CSP', () => {
  const config = JSON.parse(readFileSync(join(repoRoot, 'docs-site/headers.json'), 'utf8'));
  const headerRule = (source) => config.headers.find((rule) => rule.source === source);
  const headerValue = (rule, key) => rule.headers.find((h) => h.key === key)?.value;

  const general = config.headers[0];
  assert.ok(general, 'a general header rule exists');
  assert.notEqual(general.source, '/(.*)', 'the general rule must not be a bare catch-all once a carved-out path exists, or it will re-apply DENY there');
  assert.match(general.source, /\(\?!catalog\/dojo\/\)/, 'the general rule excludes the whole dojo tree (control page and frames) from its own regex');
  assert.equal(headerValue(general, 'X-Frame-Options'), 'DENY', 'ordinary docs pages stay non-frameable');
  assert.ok(headerValue(general, 'Strict-Transport-Security'), 'HSTS is preserved');
  assert.ok(headerValue(general, 'X-Content-Type-Options'), 'nosniff is preserved');
  assert.ok(headerValue(general, 'Referrer-Policy'), 'Referrer-Policy is preserved');
  assert.ok(headerValue(general, 'Permissions-Policy'), 'Permissions-Policy is preserved');
  assert.ok(headerValue(general, 'Cross-Origin-Opener-Policy'), 'COOP is preserved');
  assert.doesNotMatch(headerValue(general, 'Cross-Origin-Opener-Policy') ?? '', /require-corp|credentialless/, 'no COEP-shaped value has crept into COOP');
  assert.equal(config.headers.some((rule) => rule.headers.some((h) => h.key === 'Cross-Origin-Embedder-Policy')), false, 'no rule sets COEP; only frame-ancestors/X-Frame-Options gate embedding here, so COOP alone cannot block the dojo frame');

  const csp = headerValue(general, 'Content-Security-Policy');
  assert.match(csp, /frame-ancestors 'none'/, 'the enforced docs CSP still denies framing');
  const cspReportOnly = headerValue(general, 'Content-Security-Policy-Report-Only');
  assert.ok(cspReportOnly, 'a fuller CSP is present in report-only mode while the inline Mermaid loader has no hash/nonce');
  assert.match(cspReportOnly, /default-src 'self'/);
  assert.match(cspReportOnly, /img-src[^;]*https:\/\/img\.shields\.io/, 'the private-repo status badges (img.shields.io) are allowed to load');
  assert.doesNotMatch(cspReportOnly, /unsafe-eval/);

  const controlPath = '/catalog/dojo/((?!frames/).*)';
  const control = headerRule(controlPath);
  assert.ok(control, `a dedicated rule exists for the dojo control page at ${controlPath}`);
  assert.equal(headerValue(control, 'X-Frame-Options'), 'SAMEORIGIN');
  assert.match(headerValue(control, 'Content-Security-Policy'), /frame-ancestors 'self'/);

  const framePath = '/catalog/dojo/frames/(.*)';
  const frame = headerRule(framePath);
  assert.ok(frame, `a dedicated rule exists for ${framePath}`);
  assert.equal(headerValue(frame, 'X-Frame-Options'), 'SAMEORIGIN', 'the widget-frame path may be framed by its own dojo page, nothing else');
  assert.equal(headerValue(frame, 'Content-Security-Policy'), "frame-ancestors 'self'", 'frame-ancestors only reaches the browser via a header (never a widget-document <meta> tag), so this is the sole place that can grant same-origin framing');
  // Nothing is served under this path until the dojo lands (tools/dojo/** does
  // not exist yet), so this test asserts the declared header shape only --
  // never a 200 on real content here. The live-load proof that this exact
  // header combination (COOP: same-origin + X-Frame-Options: SAMEORIGIN +
  // frame-ancestors 'self') does not block a real same-origin iframe is a
  // synthetic-fixture Playwright spec: tools/visual/docs-site-headers.spec.ts.
});
