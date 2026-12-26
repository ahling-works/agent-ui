/**
 * Builds the program site into docs-site/dist-program/: every repository
 * Markdown document at its place in the site map, the landing page, the
 * program overview and the sprint status page. GitHub Pages serves this tree
 * at the site root with the component docs (docs-site/dist) under catalog/.
 *
 * Concerns live in their own modules: lib/site-map.mts (where things go and
 * how sections are navigated), lib/markdown.mjs (document to HTML), and
 * lib/pages/* (the pages that are not documents). This file only walks,
 * reads, and writes.
 *
 * Deterministic and offline. Run after `pnpm docs:build`, whose assets
 * (root.css, docs.css, docs.js) are copied from docs-site/dist/assets.
 */

import { mkdir, rm, writeFile, readFile, readdir, stat, copyFile, cp } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPage } from '../lib/layout.mts';
import { componentSearchKeywords } from '../lib/catalog.mts';
import { esc, join as lines } from '../lib/html.mts';
import { ROOT_DOCS, SITE_URL, navFor, routeFor, sectionOf, linkTo, repoRef } from './lib/site-map.mts';
import { renderMarkdown, titleOf, rewriteMarkdownLinks } from './lib/markdown.mts';
import { landingMarkdown, llmsTxt } from './lib/pages/markdown.mts';
import { buildBadges } from './lib/badges.mts';
import { landingPage } from './lib/pages/landing.mts';

const here = dirname(fileURLToPath(import.meta.url));
const docsSite = join(here, '..');
const repoRoot = join(docsSite, '..');
const docsDist = join(docsSite, 'dist');
const outDir = join(docsSite, 'dist-program');

async function walk(dir) {
  const out = [];
  for (const entry of (await readdir(dir)).sort()) {
    const full = join(dir, entry);
    if ((await stat(full)).isDirectory()) out.push(...(await walk(full)));
    else if (entry.endsWith('.md')) out.push(full);
  }
  return out;
}

async function emit(relPath, contents) {
  const path = join(outDir, relPath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, 'utf8');
}

async function readPages() {
  const rels = [
    ...ROOT_DOCS.map((d) => d.rel),
    ...(await walk(join(repoRoot, 'docs'))).map((f) => relative(repoRoot, f).split('\\').join('/')),
  ];
  const pages = [];
  for (const rel of rels) {
    const href = routeFor(rel);
    if (!href) continue;
    const source = await readFile(join(repoRoot, rel), 'utf8');
    const root = ROOT_DOCS.find((d) => d.rel === rel);
    pages.push({ rel, href, title: root?.title ?? titleOf(source, rel), source, section: sectionOf(href) });
  }
  return pages;
}

async function exampleSearchEntries() {
  const examples = [
    ['Prepare a discovery interview', 'discovery-intake/index.html', 'Choose services and build an engagement brief from manual or calendar details.'],
    ['Run a discovery interview', 'discovery-live/index.html', 'Follow the question rail, transcript, and cited mentions.'],
    ['Compose a shift handoff', 'conversation-handoff/index.html', 'Draft a message with a suggested prompt, an attachment, or a mention.'],
    ['Review an agent handoff', 'conversation-review/index.html', 'Compare replies and inspect the agents and tools behind them.'],
    ['Capture a voice note', 'conversation-media/index.html', 'Review a voice note, listen to transcript cues, and resume a paused run.'],
    ['Industry workflows', 'industries/index.html', 'Search by industry, profession, source or task. Try a sample case and edit the layout in Studio.'],
    ['Decision inbox', 'decision-inbox/index.html', 'Review a waiting request, check the tradeoffs, and record its answer.'],
    ['Working examples', 'recipes/index.html', 'Try complete tasks with sample data.'],
    ['Community recipes', 'community.html', 'See recipes people made and shared, and share your own.'],
    ['MCP App library', 'mcp-library/index.html', 'Open a sandboxed review app and its text answer.'],
    ['Dispatch workspace', 'workspace-review/index.html', 'Switch projects, open a pane, inspect worktrees, and restore a saved layout.'],
    ['Investigate a run', 'operations/runs/index.html', 'Read terminal output and follow a failed run.'],
  ];
  const checked = await Promise.all(examples.map(async ([title, path, summary]) => {
    const present = await stat(join(docsDist, path)).then(file => file.isFile(), () => false);
    const href = `catalog/${path}`;
    return present ? { title, section: 'example', href, url: `${SITE_URL}/${href}`, summary } : null;
  }));
  return checked.filter(Boolean);
}

async function main() {
  const catalog = JSON.parse(await readFile(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));
  const site = {
    packageVersion: catalog.packageVersion,
    schemaVersion: String(catalog.schemaVersion),
    catalogId: catalog.catalogId,
    componentCount: Array.isArray(catalog.components) ? catalog.components.length : Object.keys(catalog.components ?? {}).length,
    commit: process.env.GITHUB_SHA ?? '',
  };
  const pages = await readPages();

  await rm(outDir, { recursive: true, force: true });
  await mkdir(join(outDir, 'assets'), { recursive: true });
  for (const asset of ['root.css', 'docs.css', 'docs.js']) {
    await copyFile(join(docsDist, 'assets', asset), join(outDir, 'assets', asset));
  }
  // Mermaid renders the docs' diagrams in the browser. The ESM build loads
  // only the chunks a page's diagram types need, so the whole chunk directory
  // ships and the network cost stays per diagram, not per site.
  const mermaidDist = join(repoRoot, 'node_modules/mermaid/dist');
  await mkdir(join(outDir, 'assets/mermaid'), { recursive: true });
  await copyFile(join(mermaidDist, 'mermaid.esm.min.mjs'), join(outDir, 'assets/mermaid/mermaid.esm.min.mjs'));
  await cp(join(mermaidDist, 'chunks/mermaid.esm.min'), join(outDir, 'assets/mermaid/chunks/mermaid.esm.min'), { recursive: true });
  await emit('.nojekyll', '');

  const common = (href) => {
    const section = sectionOf(href);
    const navLabel = section === 'home' ? 'Get started' : 'Documentation';
    const navPlaceholder = section === 'home' ? 'Jump to a section' : 'Filter documentation';
    return { nav: navFor(href, pages), navLabel, navPlaceholder, searchIndex: [], site, section };
  };

  const landing = landingPage(site, pages);
  await emit('index.md', landingMarkdown(site, pages));
  await emit('index.html', renderPage({ ...common('index.html'), title: 'Agent UI Kit', href: 'index.html', summary: 'Agent UI Kit program site', markdownHref: 'index.md', body: landing.body, toc: landing.toc }));


  const searchIndex = [];
  for (const page of pages) {
    const { html, toc } = renderMarkdown(page.source, page.rel, page.href);
    const body = lines([
      '<div class="prose prose-doc">',
      html,
      '</div>',
      `<p class="note note-info">Source: ${repoRef('blob', page.rel, { label: page.rel })}</p>`,
    ]);
    const mdHref = page.href.replace(/\.html$/, '.md');
    await emit(mdHref, rewriteMarkdownLinks(page.source, page.rel, page.href));
    await emit(page.href, renderPage({ ...common(page.href), title: page.title, href: page.href, summary: page.title, markdownHref: mdHref.split('/').pop(), body, toc }));
    searchIndex.push({ title: page.title, section: page.section, href: page.href, url: `${SITE_URL}/${page.href}`, markdown: `${SITE_URL}/${mdHref}`, headings: toc.map((t) => t.text) });
  }

  /* The agent surfaces at the site root. llms.txt indexes every Markdown
     twin (site pages here, component pages from the catalog build) and
     the machine surfaces; llms-full.txt is the same set in one file. */
  const components = Array.isArray(catalog.components) ? catalog.components : Object.values(catalog.components ?? {});
  const machine = JSON.parse(await readFile(join(docsDist, 'machine/index.json'), 'utf8'));
  try { machine.categories = JSON.parse(await readFile(join(docsDist, 'categories.json'), 'utf8')); } catch { machine.categories = []; }
  await emit('llms.txt', llmsTxt(site, pages, components, machine));
  const full = [];
  const pushFile = async (label, path) => { full.push(`<!-- ${label} -->\n\n${(await readFile(path, 'utf8')).trim()}`); };
  await pushFile('index.md', join(outDir, 'index.md'));
  for (const section of ['agents', 'components', 'tokens', 'a2ui', 'ag-ui', 'mcp-apps', 'dotnet', 'contributing', 'releasing']) {
    for (const page of pages.filter((p) => p.href.startsWith(`docs/${section}/`))) await pushFile(page.href.replace(/\.html$/, '.md'), join(outDir, page.href.replace(/\.html$/, '.md')));
  }
  await pushFile('catalog/index.md', join(docsDist, 'index.md'));
  await pushFile('catalog/tokens.md', join(docsDist, 'tokens.md'));
  for (const c of components) await pushFile(`catalog/components/${c.tagName}.md`, join(docsDist, 'components', `${c.tagName}.md`));
  for (const page of pages.filter((p) => p.href.startsWith('reference/'))) await pushFile(page.href.replace(/\.html$/, '.md'), join(outDir, page.href.replace(/\.html$/, '.md')));
  await emit('llms-full.txt', full.join('\n\n---\n\n') + '\n');

  for (const c of components) {
    const href = `catalog/components/${c.tagName}.html`;
    searchIndex.push({
      title: c.name, section: 'catalog', href, url: `${SITE_URL}/${href}`,
      markdown: `${SITE_URL}/${href.replace(/\.html$/u, '.md')}`,
      headings: ['Usage', 'Properties', 'Events', 'Parts', 'Designed states'],
      summary: String(c.description ?? '').split(/(?<=\.)\s/)[0],
      keywords: componentSearchKeywords(c),
    });
  }
  searchIndex.push(...await exampleSearchEntries());
  await emit('search-index.json', JSON.stringify(searchIndex, null, 2) + '\n');

  const urls = [
    'index.html', 'index.md', 'llms.txt', 'llms-full.txt',
    'catalog/index.html', 'catalog/index.md', 'catalog/playground.html', 'catalog/community.html', 'catalog/accessibility.html', 'catalog/tokens.html', 'catalog/tokens.md', 'catalog/machine/index.json',
    ...pages.flatMap((p) => [p.href, p.href.replace(/\.html$/, '.md')]),
    ...components.flatMap((c) => [`catalog/components/${c.tagName}.html`, `catalog/components/${c.tagName}.md`]),
  ];
  await emit('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE_URL}/${u}</loc></url>`).join('\n')}\n</urlset>\n`);
  // README status badges for a private repository: shields.io endpoint JSON
  // on the public site (see lib/badges.mts).
  for (const { name, json } of await buildBadges()) await emit(`badges/${name}.json`, JSON.stringify(json) + '\n');

  await emit('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n# Agents: start at ${SITE_URL}/llms.txt\n`);

  await emit('pages.json', JSON.stringify(pages.map(({ rel, href, title, section }) => ({ rel, href, title, section })), null, 2) + '\n');
  console.log(`program site: ${pages.length + 1} pages -> ${relative(repoRoot, outDir)}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
