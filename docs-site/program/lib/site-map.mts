/**
 * The information architecture of the program site: which repository
 * documents exist, where each one lives on the site, how sections group
 * them, and how a page's sidebar is built. Nothing here renders; the page
 * modules read this map and the build orchestrator walks it.
 *
 * Site tree (every page is `<path>.html`, so it opens off file:// as well as
 * off GitHub Pages):
 *
 *   index.html                       landing
 *   docs/index.html                  docs/README.md
 *   docs/<section>/index.html        docs/<section>/README.md
 *   docs/<section>/<page>.html       docs/<section>/<page>.md
 *   reference/readme.html            README.md
 *   reference/support.html           SUPPORT.md
 *   reference/upgrading.html         UPGRADING.md
 *   reference/third-party-notices.html THIRD-PARTY-NOTICES.md
 *   catalog/                         the component docs (docs-site/dist), assembled beside this tree
 */

import { posix } from 'node:path';
import { SITE_URL } from '../../lib/site-url.mts';
import { REPO_URL, ORG_URL, repoIsPublic, repoRef, isRepoHost, externalAnchor } from '../../lib/repo-ref.mts';
import { recipes } from '../../showcase-recipes/build.mts';

/* SITE_URL, REPO_URL and ORG_URL used to be hardcoded here (the old GitHub
   Pages host, and this org's GitHub URLs with no gating for the repo being
   private). Both now come from one shared source each -- see
   docs-site/lib/site-url.mts and docs-site/lib/repo-ref.mts -- and are
   re-exported so every existing `from './site-map.mts'` import in this
   directory keeps working unchanged. */
export { SITE_URL, REPO_URL, ORG_URL, repoIsPublic, repoRef, isRepoHost, externalAnchor };

export const ROOT_DOCS = [
  { rel: 'README.md', href: 'reference/readme.html', title: 'About the repository' },
  { rel: 'SUPPORT.md', href: 'reference/support.html', title: 'Support and compatibility' },
  { rel: 'UPGRADING.md', href: 'reference/upgrading.html', title: 'Upgrading coordinated packages' },
  { rel: 'THIRD-PARTY-NOTICES.md', href: 'reference/third-party-notices.html', title: 'Third-party notices' },
];

/** Documentation sections in reading order, with the label the site shows. */
export const DOC_SECTIONS = [
  { dir: 'agents', label: 'For coding agents', blurb: 'How an agent reads this library: llms.txt, Markdown twins, the machine surfaces, the catalog MCP server, recipes.' },
  { dir: 'components', label: 'Components', blurb: 'The catalog, designed states, events and parts, personalization, localization, accessibility, authoring, guards, budget.' },
  { dir: 'tokens', label: 'Tokens', blurb: 'The --aui-* cascade, themes and palettes, host adapters, contrast, personalization axes.' },
  { dir: 'a2ui', label: 'A2UI (declarative)', blurb: 'Surfaces an agent describes in a payload the runtime validates and maps onto the catalog.' },
  { dir: 'ag-ui', label: 'AG-UI (streaming runs)', blurb: 'The run protocol reduced into component state at a host-owned boundary.' },
  { dir: 'mcp-apps', label: 'MCP Apps (embedded)', blurb: 'Self-contained ui:// widgets served by an MCP server into a sandbox.' },
  { dir: 'effect', label: 'Effect host', blurb: 'The controlled TypeScript bindings and the A2UI Effect runtime.' },
  { dir: 'contributing', label: 'Contributing', blurb: 'Setup, the gates, the workflow, boundaries, the API contract.' },
];

const catalogPages = new Map([
  ['catalog/mcp-library/', 'catalog/mcp-library/index.html'],
  ['catalog/recipes/', 'catalog/recipes/index.html'],
  ['catalog/tokens.html', 'catalog/tokens.html'],
]);
for (const { route } of recipes) {
  catalogPages.set(`catalog/${route}/`, `catalog/${route}/index.html`);
}

/** Where a repository Markdown file lives on the site, or null when it is not published. */
export function routeFor(rel) {
  if (rel === 'examples/first-component/index.html') return 'catalog/starter/index.html';
  const catalogPage = catalogPages.get(rel);
  if (catalogPage) return catalogPage;
  const root = ROOT_DOCS.find((d) => d.rel === rel);
  if (root) return root.href;
  // Internal plans, specs and sprint records are repository history, not site pages.
  if (rel.startsWith('docs/superpowers/')) return null;
  if (rel === 'docs/README.md') return 'docs/index.html';
  const section = rel.match(/^docs\/([^/]+)\/(.+)\.md$/);
  if (section) return `docs/${section[1]}/${section[2] === 'README' ? 'index' : section[2]}.html`;
  return null;
}

export function sectionOf(href) {
  if (href === 'index.html') return 'home';
  if (href.startsWith('docs/')) return 'docs';
  if (href.startsWith('reference/')) return 'docs';
  return 'home';
}

export function dateOf(rel) {
  const m = rel.match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

/** A relative link from one site page to another. */
export function linkTo(fromHref, toHref) {
  const out = posix.relative(posix.dirname(fromHref), toHref);
  return out || posix.basename(toHref);
}

/**
 * Sidebar groups for a page, scoped to its section so a reader of the docs
 * sees the docs tree and the home page sees the primary sections, not one
 * list of everything. Hrefs are ROOT-relative: the layout prefixes the
 * page's depth (`../` per directory) itself, so a nested page must not.
 */
export function navFor(href, pages) {
  const section = sectionOf(href);
  const pagesIn = (prefix) => pages.filter((p) => p.href.startsWith(prefix)).sort((a, b) => (a.href.endsWith('index.html') ? -1 : b.href.endsWith('index.html') ? 1 : a.title.localeCompare(b.title)));
  const item = (p, label = p.title) => ({ href: p.href, label, search: label, tag: p.tag });
  const docsIndex = pages.find((p) => p.href === 'docs/index.html');

  /* Home is a landing page, not a reader mid-way through documentation --
     it carries its own hero and primary-nav CTAs already. Inheriting the
     full 11-group docs tree below buried the site's other four primary
     sections (Catalog and Playground were unreachable from the mobile
     hamburger menu entirely). This mirrors the five primary-nav sections
     (layout.mts's SECTIONS) instead. See A-P1#3. */
  if (section === 'home') {
    return [
      {
        title: 'Get started',
        items: [
          { href: 'index.html', label: 'Home' },
          { href: 'catalog/index.html', label: 'Catalog', search: 'Catalog' },
          { href: 'catalog/recipes/', label: 'Working examples', search: 'Working examples' },
          { href: 'catalog/playground.html', label: 'Playground', search: 'Playground' },
          { href: 'catalog/community.html', label: 'Community recipes', search: 'Community recipes' },
          ...(docsIndex ? [item(docsIndex, 'Documentation')] : []),
        ],
      },
    ];
  }

  const groups = [
    {
      title: 'Start here',
      items: [
        { href: 'index.html', label: 'Home' },
        ...(docsIndex ? [item(docsIndex, 'Documentation')] : []),
        ...ROOT_DOCS.map((d) => ({ href: d.href, label: d.title, search: d.title })),
      ],
    },
    ...DOC_SECTIONS.map((section) => ({
      title: section.label,
      searchable: true,
      items: pagesIn(`docs/${section.dir}/`).map((p) => item(p, p.href.endsWith('index.html') ? 'Overview' : p.title)),
    })).filter((g) => g.items.length > 0),
  ];
  return groups;
}
