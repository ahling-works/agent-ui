import { html, nothing, type TemplateResult } from 'lit';
import type { CompositionIssue, CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { DropZone, Rect } from './drop-target.js';
import { icon } from './icons.js';
import { partLabel } from './parts.js';

const TITLE_PROPS = ['title', 'heading', 'label', 'text', 'name', 'message'];

/** What a person would call this part: its own words when it has some, otherwise its kind. */
export function nodeTitle(node: CompositionNode): string {
  const named = TITLE_PROPS.map((name) => node.props[name]).find((value): value is string => typeof value === 'string' && value.trim() !== '');
  return named ?? partLabel(node.component);
}

export type OutlineProps = {
  readonly root: CompositionNode;
  readonly selectedId: string | undefined;
  readonly issues: readonly CompositionIssue[];
  readonly select: (id: string) => void;
};

export function outlineView({ root, selectedId, issues, select }: OutlineProps): TemplateResult {
  const troubled = new Set(issues.filter((issue) => issue.severity === 'error').map((issue) => issue.nodeId));
  const focusable = selectedId ?? 'root';
  const row = (node: CompositionNode, level: number): TemplateResult => {
    const kind = partLabel(node.component);
    const title = nodeTitle(node);
    return html`
      <button class="outline-row" type="button" role="treeitem" data-outline=${node.id} data-move=${node.id === 'root' ? nothing : node.id}
        aria-level=${level} aria-selected=${node.id === selectedId} tabindex=${node.id === focusable ? 0 : -1}
        style="--level:${level - 1}" @click=${() => select(node.id)}>
        <span class="outline-title">${node.id === 'root' ? 'Whole recipe' : title}</span>
        ${troubled.has(node.id) ? html`<span class="outline-issue" title="Needs attention">${icon('attention')}<span class="visually-hidden">Needs attention</span></span>` : nothing}
        ${title === kind && node.id !== 'root' ? nothing : html`<span class="outline-kind">${kind}</span>`}
      </button>
      ${(node.children ?? []).map((child) => row(child, level + 1))}`;
  };
  return html`<div class="outline" role="tree" aria-label="Recipe outline">${row(root, 1)}</div>`;
}

function union(rects: readonly Rect[]): Rect {
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  };
}

/** The outline takes drops through the same geometry as the canvas: each branch is a column of its children. */
export function outlineZones(
  outline: HTMLElement,
  root: CompositionNode,
  draggedId: string | undefined,
  slotsOf: (id: string) => readonly string[],
): readonly DropZone[] {
  const rows = new Map([...outline.querySelectorAll<HTMLElement>('[data-outline]')].map((element) => [element.dataset['outline'], element.getBoundingClientRect()]));
  const zones: DropZone[] = [];
  const visit = (node: CompositionNode, depth: number): Rect | undefined => {
    const own = rows.get(node.id);
    if (!own || node.id === draggedId) return undefined;
    const siblings = (node.children ?? []).filter((child) => child.id !== draggedId);
    const children = siblings.flatMap((child, index) => {
      const rect = visit(child, depth + 1);
      return rect ? [{ index, rect }] : [];
    });
    const rect = union([own, ...children.map((child) => child.rect)]);
    const [slot] = slotsOf(node.id);
    if (slot !== undefined) zones.push({ parentId: node.id, ...(slot ? { slot } : {}), rect, depth, children, end: siblings.length });
    return rect;
  };
  visit(root, 0);
  return zones;
}
