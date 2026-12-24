/**
 * The page shell every generated document shares: masthead, nested nav,
 * content column, table-of-contents rail, footer.
 *
 * Three things here are load-bearing rather than decorative:
 *
 * - `data-theme` ships on `<html>` in the markup, not applied by script. A
 *   theme applied on load would flash the default theme first, and the token
 *   stylesheet keys off the attribute alone, so it costs nothing to have it
 *   right in the first byte.
 * - The stylesheet order is tokens first, docs second. `root.css` is the
 *   shipped artifact; `docs.css` only composes what it declares. Loading them
 *   the other way round would let the docs' own chrome win over the system it
 *   documents.
 * - The script is a plain classic `<script defer>` with a relative src. These
 *   pages must open off `file://` as readily as off a server, where a
 *   `type="module"` script is blocked by the null origin.
 *
 * The shell is built out of `aui-*` elements wherever the control it needs
 * exists in the catalog. That is not decoration: a component library whose own
 * documentation is a bespoke re-implementation of its controls proves nothing
 * about the controls. Menu and Search reference targets in the document, so
 * their ARIA ID references need native buttons in the same tree.
 *
 * - The four theme buttons stay native `<button data-theme-choice>`. They are
 *   a radio-style toggle group driven by `aria-pressed`, and
 *   `theme-controls.test.mts` pins the element type, the count and the pressed
 *   invariant against a real bundle run.
 * - The narrow-viewport `<select class="theme-select">` stays native. It and
 *   the segmented group are mutually exclusive in `docs.css`.
 *
 * Custom controls upgrade when `docs.js` loads. The stylesheet reserves their
 * space while the definitions load.
 */

import { esc, join, jsonScript } from './html.mts';
import { SITE_URL } from './site-url.mts';
import { diagramLoader } from './diagram-loader.mts';
import { themeEditorButton, themeEditorPanel } from './theme-editor-markup.mts';

/** The relative prefix back to the tree this page was generated into: `../` per directory level. */
export function baseFor(href) {
  const depth = href.split('/').length - 1;
  return '../'.repeat(depth);
}


const SECTIONS = [
  { id: 'home', label: 'Home', href: 'index.html' },
  { id: 'docs', label: 'Docs', href: 'docs/index.html' },
  { id: 'catalog', label: 'Catalog', href: 'catalog/index.html' },
  { id: 'playground', label: 'Playground', href: 'catalog/playground.html' },
  { id: 'community', label: 'Community', href: 'catalog/community.html' },
];

function primaryNav(siteRoot, active, href) {
  return SECTIONS.map((section) => {
    const current = section.href === href ? 'page' : 'location';
    const currentAttr = section.id === active ? ` aria-current="${current}"` : '';
    return `<a href="${esc(siteRoot + section.href)}"${currentAttr}>${esc(section.label)}</a>`;
  }).join('\n    ');
}

function navMarkup(nav, activeHref, base, catalogPage) {
  return join(
    nav.map((group) => {
      const items = group.items
        .map((item) => {
          const current = item.href === activeHref ? ' aria-current="page"' : '';
          const searchKey = catalogPage ? item.search : item.href;
          const searchAttrs = searchKey
            ? ` data-search-item="${esc(searchKey)}" data-search-scope="nav"`
            : '';
          return join([
            `<li${searchAttrs}>`,
            `<a href="${esc(base + item.href)}"${current}>`,
            esc(item.label),
            item.tag ? `<span class="nav-tag">${esc(item.tag)}</span>` : '',
            '</a>',
            '</li>',
          ]);
        })
        .join('\n');

      const groupAttrs = group.searchable || !catalogPage ? ' data-search-group data-search-scope="nav"' : '';
      const open = group.alwaysOpen || group.items.some((item) => item.href === activeHref) ? ' open' : '';
      const groupId = group.id ? ` id="${esc(group.id)}"` : '';
      /* The badge carries `data-search-count` for the same reason the index
         page's counters do: a count printed over a filtered list has to be the
         FILTERED count. Without it this badge kept publishing the catalog
         total -- "Agent surfaces 17" over two rows, "Forms and input 13" over
         five -- on the control that HOSTS the filter field, one DOM level from
         it, in the same viewport at the same keystroke. The recompute loop in
         `client/runtime.ts` resolves the attribute's value with
         `getElementById`, so the group needs an id for the badge to reach it. */
      const count = group.count
        ? `<aui-badge class="nav-count"${group.id ? ` data-search-count="${esc(group.id)}"` : ''}`
          + ` label="${esc(String(group.count))}" variant="subtle"></aui-badge>`
        : '';
      return join([
        `<details class="nav-group"${groupId}${open}${groupAttrs}>`,
        `<summary>${esc(group.title)}${count}</summary>`,
        '<ul class="nav-list">',
        items,
        '</ul>',
        '</details>',
      ]);
    }),
  );
}

function tocLinks(toc, trackScroll = false) {
  return join(toc.map((item) =>
    `<li${item.level >= 3 ? ' class="toc-sub"' : ''} data-search-group-link="${esc(item.id)}"><a href="#${esc(item.id)}"${trackScroll ? ` data-toc-link="${esc(item.id)}"` : ''}>${esc(item.text)}</a></li>`,
  ));
}

function tocMarkup(toc) {
  if (!toc || toc.length === 0) return '';
  return join([
    '<nav class="toc" aria-labelledby="toc-heading">',
    '<h2 id="toc-heading">On this page</h2>',
    '<ol>',
    tocLinks(toc, true),
    '</ol>',
    '</nav>',
  ]);
}

export function compactToc(toc) {
  const sections = toc?.filter((item) => item.level === 2) ?? [];
  if (sections.length === 0) return '';
  return `<details class="compact-toc"><summary>On this page</summary><ol>${tocLinks(sections)}</ol></details>`;
}

function sidebarContents(page, base, catalogPage) {
  if (page.section === 'home') return `<ol class="nav-list nav-list-home">${tocLinks(page.toc ?? [])}</ol>`;
  return `<div class="search-field">
      <aui-text-input
        id="nav-search"
        type="search"
        variant="filled"
        label="${esc(page.navPlaceholder ?? 'Filter components')}"
        placeholder="${esc(page.navPlaceholder ?? 'Filter components')}"
        value=""
        autocomplete="off"
        spellcheck="false"
        data-search="nav,index" data-search-unit="${catalogPage ? 'component' : 'page'}"></aui-text-input>
      <p class="search-status" data-search-status="nav" role="status"></p>
      <aui-button label="Clear filter" variant="outline" size="lg" data-clear-filter hidden></aui-button>
    </div>
${page.section === 'catalog' ? '' : compactToc(page.toc)}
${navMarkup(page.nav, page.href, base, catalogPage)}`;
}

function sidebarSearchIndex(nav) {
  return nav.flatMap((group) => group.items.map((item) => ({
    name: item.href,
    description: `${group.title} ${item.label}`,
  })));
}

/**
 * @param {object} page
 * @param {string} page.title      Document title, without the site suffix.
 * @param {string} page.href       This page's path, relative to dist/.
 * @param {string} page.body       Rendered `<main>` contents.
 * @param {Array}  page.nav        Sidebar groups.
 * @param {Array}  page.toc        Headings for the right rail.
 * @param {Array}  page.searchIndex Component index, embedded for search.
 * @param {object} page.site       Version and catalog identifiers.
 * @param {string} [page.siteRoot] Relative prefix to the assembled site's root
 *                                 (defaults to the tree root; the catalog tree
 *                                 sits one level below the site root and passes
 *                                 base + '../').
 * @param {string} [page.section]  Which primary section is current.
 * @param {string} [page.navLabel] Accessible label for the sidebar.
 * @param {string} [page.markdownHref] The page's Markdown twin, relative to the page.
 */
export function renderPage(page) {
  const base = baseFor(page.href);
  const catalogPage = ['catalog', 'playground', 'community'].includes(page.section);
  const canonical = SITE_URL + '/' + (catalogPage ? 'catalog/' : '') + page.href;
  const siteRoot = page.siteRoot ?? base;
  const section = page.section ?? 'catalog';
  const assembledHref = catalogPage ? `catalog/${page.href}` : page.href;
  // The component chunks live beside the catalog's script in the assembled site.
  const scriptBase = catalogPage ? base : `${siteRoot}catalog/`;
  const index = catalogPage ? page.searchIndex : sidebarSearchIndex(page.nav);
  return `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<link rel="canonical" href="${esc(canonical)}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(section === 'home' ? 'Agent UI Kit' : `${page.title} - Agent UI Kit`)}</title>
<meta name="description" content="${esc(page.summary ?? '')}">
<link rel="stylesheet" href="${base}assets/root.css">
<link rel="stylesheet" href="${base}assets/docs.css">
<script defer src="${scriptBase}assets/docs.js"></script>
${page.markdownHref ? `<link rel="alternate" type="text/markdown" href="${esc(page.markdownHref)}" title="${esc(page.title)} as Markdown">` : ''}
<link rel="alternate" type="text/plain" href="${siteRoot}llms.txt" title="llms.txt">
</head>
<body>
<a class="skip-nav" href="#content">Skip to content</a>

<header class="masthead">
  <button type="button" class="icon-button" aria-label="${section === 'home' ? 'On this page' : 'Page menu'}" title="${section === 'home' ? 'On this page' : 'Page menu'}" aria-controls="docs-sidebar" aria-expanded="false" data-sidebar-toggle>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11m-11 4h11m-11 4h7"/></svg>
  </button>
  <a class="masthead-brand" href="${siteRoot}index.html">
    <span class="mark" aria-hidden="true"></span>
    Agent UI Kit
    <span class="masthead-version">v${esc(page.site.packageVersion)}</span>
  </a>
  <nav class="primary-nav" aria-label="Sections">
    ${primaryNav(siteRoot, section, assembledHref)}
  </nav>
  <span class="masthead-spacer"></span>
  <span class="palette-button">
    <button type="button" data-palette-open aria-label="Search this site" title="Search this site" aria-controls="site-palette" aria-haspopup="dialog">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="6.7" cy="6.7" r="4"/><path d="m10 10 3.5 3.5"/></svg>
      <span>Search</span>
      <kbd aria-hidden="true" data-search-shortcut>Ctrl K</kbd>
    </button>
  </span>
  <label class="theme-select-wrap">
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="3"/><path d="M8 1.5v1m0 11v1m6.5-6.5h-1m-11 0h-1m11.1-4.6-.7.7m-7.8 7.8-.7.7m0-9.2.7.7m7.8 7.8.7.7"/></svg>
    <select class="theme-select" data-theme-select aria-label="Theme" title="Theme">
      <option value="system">System</option>
      <option value="light">Light</option>
      <option value="dark">Dark</option>
      <option value="truedark">True dark</option>
    </select>
  </label>
  <div class="segmented" role="group" aria-label="Theme">
    <button type="button" data-theme-choice="system" aria-pressed="true">System</button>
    <button type="button" data-theme-choice="light" aria-pressed="false">Light</button>
    <button type="button" data-theme-choice="dark" aria-pressed="false">Dark</button>
    <button type="button" data-theme-choice="truedark" aria-pressed="false">True dark</button>
  </div>
  ${themeEditorButton}
</header>
${themeEditorPanel}

<div class="shell" data-section="${esc(section)}">
  <nav class="sidebar" id="docs-sidebar" tabindex="-1" aria-label="${esc(section === 'home' ? 'On this page' : page.navLabel ?? 'Documentation')}">
${sidebarContents(page, base, catalogPage)}
  </nav>

  <main id="content" tabindex="-1">
${page.section === 'catalog' && !page.href.startsWith('components/') ? compactToc(page.toc) : ''}
${page.body}
    <footer class="page-foot">
      <p>Agent UI Kit ${esc(page.site.packageVersion)} · Catalog <code>${esc(page.site.catalogId)}</code> · Schema ${esc(page.site.schemaVersion)}</p>
    </footer>
  </main>

${tocMarkup(page.toc)}
</div>

<dialog class="palette" id="site-palette" data-palette data-site-root="${siteRoot}" aria-label="Search this site">
  <form class="palette-form" role="search" method="dialog">
    <input class="palette-input" type="search" placeholder="Components, docs, plans… (type to search)" autocomplete="off" spellcheck="false" aria-label="Search" aria-controls="palette-results" aria-expanded="false" role="combobox" data-palette-input>
    <button type="button" class="palette-close" data-palette-close aria-label="Close">Esc</button>
  </form>
  <ol class="palette-results" id="palette-results" role="listbox" data-palette-results></ol>
  <div class="palette-empty" hidden data-palette-empty>
    <p role="status">No matches. Try fewer words or a component name such as Select.</p>
    <nav aria-label="Browse without search">
      <a href="${siteRoot}catalog/index.html">Browse components</a>
      <a href="${siteRoot}docs/index.html">Browse docs</a>
    </nav>
  </div>
  <p class="palette-hint"><kbd>↑</kbd><kbd>↓</kbd> to move, <kbd>Enter</kbd> to open, <kbd>Esc</kbd> to close. <kbd>/</kbd> or <kbd data-search-shortcut>Ctrl K</kbd> opens search.</p>
</dialog>
<script id="docs-index-data" type="application/json">${jsonScript(index)}</script>
${page.body.includes('class="mermaid"') ? diagramLoader(siteRoot) : ''}</body>
</html>
`;
}
