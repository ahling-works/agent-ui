import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import { horizontalArrowStep } from '../../keyboard-navigation.js';
import styles from './tree-view.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these items' },
  streaming: { title: 'More items are arriving', detail: 'The items shown so far can already be read.' },
  empty: { title: 'Nothing to show here', detail: 'There are no items at this level.', action: 'Choose another place' },
  error: { title: 'Could not show these items', detail: 'Two items share a key or the tree has no name.', action: 'Retry' },
  offline: { title: 'Showing the items received so far', detail: 'Reconnect before changing the selection.', action: 'Reconnect' },
  ready: { title: 'Items' },
} as const satisfies SurfaceStateCopy;

export const TREE_NODE_KINDS = ['folder', 'file', 'site', 'library', 'list', 'item'] as const;
export type TreeNodeKind = (typeof TREE_NODE_KINDS)[number];
export type TreeSelectionMode = 'single' | 'multiple';

export type TreeNode = {
  readonly key: string;
  readonly label: string;
  readonly parentKey?: string | undefined;
  readonly kind?: TreeNodeKind | undefined;
  readonly detail?: string | undefined;
  readonly hasChildren?: boolean | undefined;
  readonly childrenStatus?: 'idle' | 'loading' | 'error' | undefined;
  readonly childrenError?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly disabledReason?: string | undefined;
};

/** Every visible row, flattened in reading order. */
type Row = {
  readonly node: TreeNode;
  readonly level: number;
  readonly size: number;
  readonly position: number;
  readonly parent: string | undefined;
  readonly branch: boolean;
  /** How many children the host has already supplied. */
  readonly known: number;
};

/** One small glyph per node kind, drawn in currentColor on a 16px grid. */
const KIND_PATHS: Record<TreeNodeKind, string> = {
  folder: 'M2 4.5h4l1.5 1.5H14v6.5H2z',
  file: 'M4 2h5l3 3v9H4zM9 2v3h3',
  site: 'M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2M2 8h12M8 2c2 2 2 10 0 12M8 2c-2 2-2 10 0 12',
  library: 'M3 3h3v10H3zM7 3h3v10H7zM11 4l2.5-.5 1.5 9.5-2.5.5z',
  list: 'M5 4h9M5 8h9M5 12h9M2 4h.01M2 8h.01M2 12h.01',
  item: 'M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
};

const MAX_DEPTH = 12;
const TYPE_AHEAD_RESET_MS = 500;

function kindOf(row: Row): TreeNodeKind {
  const { kind } = row.node;
  if (kind && TREE_NODE_KINDS.includes(kind)) return kind;
  return row.branch ? 'folder' : 'file';
}

/** Children grouped under their parent key ('' for roots), in supplied order. */
export function groupTreeNodes(nodes: readonly TreeNode[]): Map<string, TreeNode[]> {
  const groups = new Map<string, TreeNode[]>();
  for (const node of nodes) {
    const parent = node.parentKey ?? '';
    const group = groups.get(parent);
    if (group) group.push(node); else groups.set(parent, [node]);
  }
  return groups;
}

/**
 * Whether a flat node list forms one well-shaped forest: unique non-blank
 * keys, every parent present, no cycles, and no deeper than MAX_DEPTH.
 */
export function validTreeNodes(nodes: readonly TreeNode[]): boolean {
  const keys = new Set<string>();
  for (const node of nodes) {
    if (typeof node?.key !== 'string' || node.key === '' || typeof node.label !== 'string' || keys.has(node.key)) return false;
    keys.add(node.key);
  }
  const groups = groupTreeNodes(nodes);
  let reached = 0;
  const walk = (parent: string, depth: number): boolean => {
    if (depth > MAX_DEPTH) return false;
    for (const node of groups.get(parent) ?? []) {
      reached += 1;
      if (!walk(node.key, depth + 1)) return false;
    }
    return true;
  };
  return walk('', 1) && reached === nodes.length;
}

/** The node and its ancestors, root first; empty when the key is unknown. */
export function treeNodePath(nodes: readonly TreeNode[], key: string): TreeNode[] {
  const byKey = new Map(nodes.map((node) => [node.key, node]));
  const path: TreeNode[] = [];
  for (let node = byKey.get(key); node && path.length <= MAX_DEPTH; node = node.parentKey ? byKey.get(node.parentKey) : undefined) path.unshift(node);
  return path;
}

/**
 * A hierarchical list a person can walk with arrow keys, open lazily, and pick
 * from — one item or several. It never loads anything: opening a branch whose
 * children are unknown emits `aui-tree-view-expand-changed`, and the host appends the children
 * (or sets a per-branch loading or error status on the node).
 */
@customElement('aui-tree-view')
export class TreeView extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Accessible name for the tree. */
  @property({ type: String }) accessor label = '';

  /** Every known node, flat; a child names its parent with parentKey. */
  @property({ type: Array }) accessor nodes: readonly TreeNode[] = [];

  /** Keys of the branches shown open. Local changes are reported with `aui-tree-view-expand-changed`. */
  @property({ type: Array, attribute: 'expanded-keys' }) accessor expandedKeys: readonly string[] = [];

  /** Keys of the selected nodes. Local changes are reported with `aui-tree-view-selection-changed`. */
  @property({ type: Array, attribute: 'selected-keys' }) accessor selectedKeys: readonly string[] = [];

  /** Whether one node or several can be selected. */
  @property({ type: String, attribute: 'selection-mode' }) accessor selectionMode: TreeSelectionMode = 'single';

  /** Keep the tree readable and navigable while refusing expand and select. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  @state() private accessor expanded = new Set<string>();
  @state() private accessor selected = new Set<string>();
  @state() private accessor activeKey = '';

  private typed = '';
  private typedTimer: ReturnType<typeof setTimeout> | undefined;

  protected override get keepsContentWhenOffline(): boolean { return true; }
  protected override get reservesReadyBox(): boolean { return true; }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate?.(changed);
    if (changed.has('expandedKeys')) this.expanded = new Set(Array.isArray(this.expandedKeys) ? this.expandedKeys : []);
    if (changed.has('selectedKeys') || changed.has('selectionMode')) {
      const keys = Array.isArray(this.selectedKeys) ? this.selectedKeys : [];
      this.selected = new Set(this.selectionMode === 'multiple' ? keys : keys.slice(0, 1));
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.typedTimer);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    const nodes = Array.isArray(this.nodes) ? this.nodes : [];
    if (this.label.trim() === '' || !validTreeNodes(nodes) || !['single', 'multiple'].includes(this.selectionMode)) return 'error';
    if (supplied === 'ready' && nodes.length === 0) return 'empty';
    return supplied;
  }

  private get interactive(): boolean {
    return !this.disabled && this.stateKind === 'ready';
  }

  private rows(): Row[] {
    const rows: Row[] = [];
    const nodes = Array.isArray(this.nodes) ? this.nodes : [];
    if (!validTreeNodes(nodes)) return rows;
    const groups = groupTreeNodes(nodes);
    const walk = (parent: string, level: number): void => {
      const siblings = groups.get(parent) ?? [];
      siblings.forEach((node, index) => {
        const known = groups.get(node.key)?.length ?? 0;
        const branch = node.hasChildren === true || known > 0;
        rows.push({ node, level, size: siblings.length, position: index + 1, parent: parent || undefined, branch, known });
        if (branch && this.expanded.has(node.key)) walk(node.key, level + 1);
      });
    };
    walk('', 1);
    return rows;
  }

  private emit(name: string, detail: object): void {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private toggle(row: Row, open = !this.expanded.has(row.node.key)): void {
    if (!row.branch || !this.interactive) return;
    const { node } = row;
    const retry = open && this.expanded.has(node.key) && node.childrenStatus === 'error';
    if (open === this.expanded.has(node.key) && !retry) return;
    const next = new Set(this.expanded);
    if (open) next.add(node.key); else next.delete(node.key);
    this.expanded = next;
    this.emit('aui-tree-view-expand-changed', {
      key: node.key,
      expanded: open,
      loadChildren: open && (row.known === 0 || node.childrenStatus === 'error'),
    });
  }

  private select(row: Row, mode: 'replace' | 'toggle' = this.selectionMode === 'multiple' ? 'toggle' : 'replace'): void {
    if (!this.interactive || row.node.disabled) return;
    const key = row.node.key;
    let next: Set<string>;
    if (this.selectionMode === 'multiple' && mode === 'toggle') {
      next = new Set(this.selected);
      if (next.has(key)) next.delete(key); else next.add(key);
    } else {
      if (this.selected.size === 1 && this.selected.has(key)) return;
      next = new Set([key]);
    }
    this.selected = next;
    this.emit('aui-tree-view-selection-changed', { key, selectedKeys: [...next] });
  }

  private focusRow(key: string): void {
    this.activeKey = key;
    void this.updateComplete.then(() => {
      const target = [...(this.shadowRoot?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])].find((item) => item.dataset.key === key);
      target?.focus();
    });
  }

  private typeAhead(rows: readonly Row[], current: number, character: string): void {
    clearTimeout(this.typedTimer);
    this.typed += character.toLocaleLowerCase();
    this.typedTimer = setTimeout(() => { this.typed = ''; }, TYPE_AHEAD_RESET_MS);
    const start = this.typed.length === 1 ? current + 1 : current;
    for (let offset = 0; offset < rows.length; offset += 1) {
      const row = rows[(start + offset) % rows.length]!;
      if (row.node.label.toLocaleLowerCase().startsWith(this.typed)) {
        this.focusRow(row.node.key);
        return;
      }
    }
  }

  private onKeydown(event: KeyboardEvent, rows: readonly Row[], index: number): void {
    const row = rows[index]!;
    const open = this.expanded.has(row.node.key);
    const step = horizontalArrowStep(event.currentTarget as Element, event.key);
    let target: number | undefined;
    switch (event.key) {
      case 'ArrowDown': target = Math.min(index + 1, rows.length - 1); break;
      case 'ArrowUp': target = Math.max(index - 1, 0); break;
      case 'Home': target = 0; break;
      case 'End': target = rows.length - 1; break;
      case 'ArrowRight':
      case 'ArrowLeft':
        if (step === 1) {
          if (row.branch && (!open || row.node.childrenStatus === 'error')) this.toggle(row, true);
          else if (row.branch && rows[index + 1]?.parent === row.node.key) target = index + 1;
        } else if (row.branch && open) {
          this.toggle(row, false);
        } else if (row.parent !== undefined) {
          target = rows.findIndex((candidate) => candidate.node.key === row.parent);
        }
        break;
      case 'Enter':
        if (this.selectionMode === 'single') this.select(row, 'replace');
        else this.select(row, 'toggle');
        break;
      case ' ':
        this.select(row, 'toggle');
        break;
      case '*':
        for (const sibling of rows) if (sibling.parent === row.parent && sibling.branch) this.toggle(sibling, true);
        break;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && event.key.trim() !== '') {
          this.typeAhead(rows, index, event.key);
          event.preventDefault();
        }
        return;
    }
    event.preventDefault();
    if (target !== undefined && target >= 0) {
      const next = rows[target]!;
      if (event.shiftKey && this.selectionMode === 'multiple' && target !== index && !this.selected.has(next.node.key)) this.select(next, 'toggle');
      this.focusRow(next.node.key);
    }
  }

  private renderRow(row: Row, rows: readonly Row[], index: number, activeKey: string): TemplateResult {
    const context = getLocaleContext(this);
    const { node } = row;
    const open = row.branch && this.expanded.has(node.key);
    const id = `tv-${index}`;
    const loading = open && node.childrenStatus === 'loading';
    const failed = open && node.childrenStatus === 'error';
    const status = loading
      ? formatMessage(context, 'treeView.childrenLoading', 'Loading…')
      : failed
        ? (node.childrenError?.trim() || formatMessage(context, 'treeView.childrenError', 'Could not open this. Open it again to retry.'))
        : '';
    const reason = node.disabled ? (node.disabledReason?.trim() ?? '') : '';
    const describedBy = [status ? `${id}-status` : '', reason ? `${id}-reason` : '', node.detail ? `${id}-detail` : ''].filter(Boolean).join(' ');
    const selected = this.selected.has(node.key);
    return html`<li
      role="treeitem"
      part="item"
      data-key=${node.key}
      data-kind=${kindOf(row)}
      tabindex=${node.key === activeKey ? '0' : '-1'}
      aria-labelledby=${`${id}-label`}
      aria-describedby=${describedBy || nothing}
      aria-level=${row.level}
      aria-setsize=${row.size}
      aria-posinset=${row.position}
      aria-expanded=${row.branch ? String(open) : nothing}
      aria-selected=${node.disabled && !selected ? nothing : String(selected)}
      aria-disabled=${node.disabled ? 'true' : nothing}
      aria-busy=${loading ? 'true' : nothing}
      style=${`padding-inline-start: calc(${row.level - 1} * var(--aui-space-5, 24px) + var(--aui-space-2, 8px))`}
      @click=${() => { this.activeKey = node.key; this.select(row); }}
      @keydown=${(event: KeyboardEvent) => this.onKeydown(event, rows, index)}
      @focus=${() => { this.activeKey = node.key; }}
    ><span class="toggle" part="toggle" aria-hidden="true" data-open=${open ? 'true' : 'false'} ?hidden=${!row.branch} @click=${(event: Event) => { event.stopPropagation(); this.activeKey = node.key; this.toggle(row); }}><svg viewBox="0 0 16 16" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M6 4l4 4-4 4" /></svg></span
    ><span class="icon" part="icon" aria-hidden="true"><svg viewBox="0 0 16 16" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d=${KIND_PATHS[kindOf(row)]} /></svg></span
    ><span class="text"><span class="label" part="label" id=${`${id}-label`}>${node.label}</span
      >${node.detail ? html`<span class="detail" part="detail" id=${`${id}-detail`}>${node.detail}</span>` : nothing}${reason ? html`<span class="reason" part="reason" id=${`${id}-reason`}>${reason}</span>` : nothing}${status ? html`<span class="status" part="status" data-status=${loading ? 'loading' : 'error'} id=${`${id}-status`}>${status}</span>` : nothing}</span
    ></li>`;
  }

  private renderTree(): TemplateResult {
    const rows = this.rows();
    const activeKey = rows.some((row) => row.node.key === this.activeKey)
      ? this.activeKey
      : (rows.find((row) => this.selected.has(row.node.key)) ?? rows[0])?.node.key ?? '';
    return html`<ul
      class="root"
      part="root"
      role="tree"
      aria-label=${this.label}
      aria-multiselectable=${this.selectionMode === 'multiple' ? 'true' : nothing}
      aria-disabled=${this.interactive ? nothing : 'true'}
    >${repeat(rows, (row) => row.node.key, (row, index) => this.renderRow(row, rows, index, activeKey))}</ul>`;
  }

  /** Three indented rows, the shape of an opened branch. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-line"></span><span class="sk-line"></span>`;
  }

  protected override renderReady(): TemplateResult { return this.renderTree(); }
}

export const treeNodeSchema = z.object({
  key: limitedText().min(1).max(200).describe('Opaque host key, unique across the whole tree.'),
  parentKey: limitedText().max(200).optional().describe('Key of the parent node; omit for a root.'),
  label: limitedText().min(1).max(512).describe('Name read and matched by type-ahead.'),
  kind: z.enum(TREE_NODE_KINDS).optional().describe('Icon: folder, file, site, library, list, or item.'),
  detail: limitedText().max(512).optional().describe('Secondary line under the name.'),
  hasChildren: z.boolean().optional().describe('True when children exist but are not supplied yet.'),
  childrenStatus: z.enum(['idle', 'loading', 'error']).optional().describe('Lazy-children status of this branch.'),
  childrenError: limitedText().max(512).optional().describe('What went wrong loading children, and what to do.'),
  disabled: z.boolean().optional().describe('Readable but not selectable.'),
  disabledReason: limitedText().max(512).optional().describe('Why the node cannot be selected.'),
});

export const TreeViewEntry = defineComponent({
  name: 'TreeView',
  tagName: 'aui-tree-view',
  description: 'A keyboard-navigable WAI-ARIA tree of host-supplied nodes with lazy children, single or multiple selection, type-ahead, per-kind icons, and disabled nodes that say why. Opening a branch with unknown children emits aui-tree-view-expand-changed; the host appends children (flat, naming parentKey) or sets a per-branch loading or error status. It never fetches.',
  props: z.object({
    label: limitedText().min(1).max(200).describe('Accessible name for the tree.'),
    nodes: z.array(treeNodeSchema).max(2000).describe('Every known node, flat. Children name their parent; keys are unique.'),
    expandedKeys: z.array(z.string()).max(500).optional().describe('Keys of open branches.'),
    selectedKeys: z.array(z.string()).max(500).optional().describe('Keys of selected nodes.'),
    selectionMode: z.enum(['single', 'multiple']).optional().describe('Select one node or several. Defaults to single.'),
    disabled: z.boolean().optional().describe('Keep the tree readable while refusing expand and select.'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'nodes', kind: 'json' }, { name: 'expandedKeys', kind: 'json' },
    { name: 'selectedKeys', kind: 'json' }, { name: 'selectionMode', kind: 'string' }, { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Expand: {
      browserName: 'aui-tree-view-expand-changed',
      description: 'A branch was opened or closed. loadChildren asks the host to supply children.',
      detail: z.object({
        key: z.string().describe('Key of the branch.'),
        expanded: z.boolean().describe('Whether the branch is now open.'),
        loadChildren: z.boolean().describe('True when children are unknown or failed to load.'),
      }),
    },
    Select: {
      browserName: 'aui-tree-view-selection-changed',
      description: 'The selection changed.',
      detail: z.object({
        key: z.string().describe('Key of the node that was selected or toggled.'),
        selectedKeys: z.array(z.string()).describe('Every selected key after the change.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'item', 'toggle', 'icon', 'label', 'detail', 'reason', 'status', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Locations',
      selectionMode: 'single',
      expandedKeys: ['team', 'documents', 'projects'],
      selectedKeys: ['contracts'],
      nodes: [
        { key: 'team', label: 'Team site', kind: 'site', detail: 'Operations' },
        { key: 'documents', parentKey: 'team', label: 'Documents', kind: 'library' },
        { key: 'contracts', parentKey: 'documents', label: 'Contracts', kind: 'folder', hasChildren: true },
        { key: 'archive', parentKey: 'documents', label: 'Archive', kind: 'folder', disabled: true, disabledReason: 'Read only' },
        { key: 'projects', label: 'Projects site', kind: 'site', hasChildren: true, childrenStatus: 'loading' },
      ],
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`<aui-tree-view label=${String(props.label ?? '')} .nodes=${(props.nodes as TreeNode[]) ?? []} .expandedKeys=${(props.expandedKeys as string[]) ?? []} .selectedKeys=${(props.selectedKeys as string[]) ?? []} selection-mode=${String(props.selectionMode ?? 'single')} ?disabled=${props.disabled === true} state=${String(props.state ?? 'ready')} @aui-tree-view-expand-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)} @aui-tree-view-selection-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}></aui-tree-view>`,
});

registerComponent(TreeViewEntry);
