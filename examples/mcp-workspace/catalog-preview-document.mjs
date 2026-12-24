const layout = '<span class="preview-tile">Intake</span><span class="preview-tile">Review</span><span class="preview-tile">Handoff</span>';
const content = '<p class="preview-tile">Review notes and next steps for this sample workspace.</p>';

const slots = {
  'aui-action-card': '<p>Sample action awaiting its host.</p>',
  'aui-agent-form': '<label>Handoff note <input placeholder="Optional context"></label>',
  'aui-app-host': '<p slot="summary">Four expense documents are ready to review.</p>',
  'aui-approval-card': '<p>Sample approval. The host supplies any approval controls.</p>',
  'aui-artifact-preview': content,
  'aui-aspect-ratio': '<div class="preview-ratio">Preview frame</div>',
  'aui-box': content,
  'aui-callout': content,
  'aui-canvas': content,
  'aui-card': content,
  'aui-center': '<p class="preview-tile">Centered content</p>',
  'aui-container': layout,
  'aui-dialog': '<p>Confirm the new workspace name with the host before it changes.</p>',
  'aui-drawer': content,
  'aui-field': '<input aria-label="Sample field value" placeholder="Sample value">',
  'aui-flex': layout,
  'aui-flow': content,
  'aui-grid': layout,
  'aui-interrupt-prompt': content,
  'aui-popover': '<p>Current selection and workspace settings.</p>',
  'aui-simple-grid': layout,
  'aui-split-shell': '<p class="preview-tile" slot="primary">Source notes</p><p class="preview-tile" slot="secondary">Review output</p>',
  'aui-stack': layout,
  'aui-surface-shell': content,
  'aui-tabs': '<p class="preview-tile">Details for the current tab.</p>',
  'aui-wrap': layout,
};

const before = {
  'aui-menu': '<p class="preview-anchor">Workspace actions</p>',
  'aui-popover': '<p class="preview-anchor">Workspace context</p>',
};

export function catalogPreviewCopy(tag) {
  if (tag === 'aui-tooltip') return 'The sample tooltip is attached to the View context button.';
  return (slots[tag] ?? '').replace(/<\/[^>]+>/g, '\n').replace(/<[^>]+>/g, '').trim();
}

const previewCss = `<style>
aui-surface-shell[data-catalog-preview] > * { max-inline-size: 100%; }
.preview-tile { display: block; min-width: 0; margin: .25rem; padding: .65rem; border: 1px solid var(--aui-line-subtle); border-radius: var(--aui-radius-sm); background: var(--aui-surface-raised); overflow-wrap: anywhere; }
.preview-ratio { display: grid; block-size: 100%; place-items: center; background: var(--aui-surface-raised); }
.preview-trigger { color: var(--aui-text); background: var(--aui-surface-base); border: 1px solid var(--aui-line-strong); border-radius: var(--aui-radius-sm); padding: .55rem .85rem; font: inherit; }
.preview-anchor { margin: 0 0 .35rem; }
aui-surface-shell[data-catalog-preview] > aui-resize-handle { min-block-size: 72px; margin-inline: 6px; }
aui-surface-shell[data-catalog-preview="aui-canvas"], aui-surface-shell[data-catalog-preview="aui-command-palette"],
aui-surface-shell[data-catalog-preview="aui-dialog"], aui-surface-shell[data-catalog-preview="aui-drawer"] { min-block-size: 29rem; }
aui-surface-shell[data-catalog-preview="aui-menu"], aui-surface-shell[data-catalog-preview="aui-popover"],
aui-surface-shell[data-catalog-preview="aui-tooltip"] { min-block-size: 14rem; padding-block-start: 2rem; }
aui-surface-shell[data-catalog-preview="aui-menu"], aui-surface-shell[data-catalog-preview="aui-popover"] { position: relative; }
aui-surface-shell[data-catalog-preview="aui-menu"] > .preview-anchor,
aui-surface-shell[data-catalog-preview="aui-popover"] > .preview-anchor { position: absolute; inset-block-start: 1rem; }
aui-surface-shell[data-catalog-preview="aui-tooltip"] { padding-block-start: 3.5rem; }
</style>`;

/** Decorate only the example's copy. The published widget remains host-controlled. */
export function catalogPreviewDocument(source, tag) {
  if (!/^aui-[a-z0-9-]+$/.test(tag)) throw new Error('Invalid preview tag');
  let document = source.replace('</head>', () => previewCss + '</head>');
  const shell = /<aui-surface-shell\b[^>]*>/;
  document = document.replace(shell, opening => opening.slice(0, -1) + ` data-catalog-preview="${tag}">`);
  if (tag === 'aui-surface-shell') {
    return document.replace('</aui-surface-shell>', () => slots[tag] + '</aui-surface-shell>');
  }
  const surface = `<${tag}></${tag}>`;
  if (!document.includes(surface)) throw new Error(`Widget document is missing ${tag}`);
  if (tag === 'aui-tooltip') return document.replace(surface, () => `<${tag}><span class="preview-trigger">View context</span></${tag}>`);
  return document.replace(surface, () => `${before[tag] ?? ''}<${tag}>${slots[tag] ?? ''}</${tag}>`);
}
