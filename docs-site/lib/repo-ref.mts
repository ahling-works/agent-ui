/**
 * Central policy for links into the (currently private) GitHub repository
 * and org this site documents.
 *
 * The library ships from a private repo, but the documentation site itself
 * is a public preview (2026-09-03 ruling: keep it public, be honest about
 * what's behind it). Until a build sets `PUBLIC_REPO=1`, every
 * github.com/ahling-works/* reference this site would otherwise emit resolves
 * to a dead end for an anonymous visitor -- an "honest private preview"
 * renders those as plain, non-linked text instead of a broken promise of a
 * link. See site-audit finding B (repo-link audit) alongside A-P0#1 /
 * B-P0#3, both about this site claiming things it can't back up for an
 * unauthenticated reader.
 *
 * Shared by docs-site/lib/pages.mts (commit links in the accessibility
 * report) and every docs-site/program/lib/* module that links into the
 * repository (Source: links, the landing page's Repository card, and
 * relative-link rewriting for repository documents) via
 * docs-site/program/lib/site-map.mts's re-export.
 */

import { esc } from './html.mts';

export const REPO_URL = 'https://github.com/ahling-works/agent-ui';
export const ORG_URL = 'https://github.com/ahling-works';

/** True once a build declares the repository publicly readable. */
export function repoIsPublic(env = process.env) {
  return env.PUBLIC_REPO === '1';
}

function hrefFor(kind, ref, base) {
  switch (kind) {
    case 'commit':
      return `${REPO_URL}/commit/${ref}`;
    case 'blob':
      return `${REPO_URL}/blob/${base}/${ref}`;
    case 'issue':
      return `${REPO_URL}/issues/${ref}`;
    case 'workflow':
      return `${REPO_URL}/actions/workflows/${ref}`;
    case 'root':
      return REPO_URL;
    default:
      throw new Error(`repoRef: unknown kind "${kind}"`);
  }
}

/**
 * Renders one reference into the repository as `<code>label</code>`, linked
 * only when the repo is public.
 *
 * @param {'commit'|'blob'|'issue'|'workflow'|'root'} kind
 * @param {string|number} ref  sha | repo-relative path | issue number |
 *                              workflow filename | ignored for 'root'
 * @param {{label?: string, anchor?: string, base?: string}} [opts]
 *   `label` defaults to `String(ref)`; `anchor` is appended as `#anchor`;
 *   `base` is the branch for `blob` links, default `'main'`.
 * @returns {string} escaped HTML -- callers pass raw values in.
 */
export function repoRef(kind, ref, opts: { label?: string; anchor?: string; base?: string } = {}) {
  const { label = String(ref), anchor = '', base = 'main' } = opts;
  const safeLabel = esc(label);
  if (!repoIsPublic()) return `<code>${safeLabel}</code>`;
  const href = hrefFor(kind, ref, base) + (anchor ? `#${anchor}` : '');
  return `<a href="${esc(href)}"><code>${safeLabel}</code></a>`;
}

/** True when `href` points at a GitHub location under this (private) org. */
export function isRepoHost(href) {
  return typeof href === 'string' && (href === ORG_URL || href.startsWith(`${ORG_URL}/`));
}

/**
 * Wraps already-rendered inner HTML in an anchor to `href`, unless `href`
 * points into this org's GitHub and the repo isn't public -- in which case
 * the anchor is dropped and the inner HTML renders as plain, honestly
 * non-clickable text instead of a link that dead-ends for a visitor without
 * repository access.
 */
export function externalAnchor(href, innerHtml, { title }: { title?: string } = {}) {
  if (isRepoHost(href) && !repoIsPublic()) {
    return `<span title="Source is in a private repository during this preview">${innerHtml}</span>`;
  }
  return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}>${innerHtml}</a>`;
}
