import { html, nothing, type TemplateResult } from 'lit';
import { icon, type IconName } from './icons.js';

export type TopBarProps = {
  readonly title: string;
  readonly saveState: string;
  readonly narrow: boolean;
  readonly sheet: 'open' | 'save' | 'export' | undefined;
  readonly trying: boolean;
  readonly saving: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Undefined when the app around the builder cannot resize it. */
  readonly resize: { readonly expanded: boolean; readonly toggle: () => void } | undefined;
  readonly openRecipes: () => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly toggleTry: () => void;
  readonly showExport: () => void;
  readonly save: () => void;
};

function iconButton(name: IconName, label: string, run: () => void, disabled = false): TemplateResult {
  return html`<button class="icon-button" type="button" aria-label=${label} title=${label} ?disabled=${disabled} @click=${run}>${icon(name)}</button>`;
}

function saveLabel({ saving, sheet, narrow }: TopBarProps): string {
  if (saving && sheet !== 'save') return 'Saving…';
  return narrow ? 'Save' : 'Save recipe';
}

/**
 * A phone has no room for a button that does nothing, so Redo shows up there
 * only when it can be used, before Undo: the button under a thumb stays put.
 */
function history({ narrow, trying, canUndo, canRedo, undo, redo }: TopBarProps): TemplateResult {
  const back = iconButton('undo', 'Undo', undo, !canUndo || trying);
  const forward = iconButton('redo', 'Redo', redo, !canRedo || trying);
  if (!narrow) return html`${back}${forward}`;
  return html`${canRedo && !trying ? forward : nothing}${back}`;
}

export function topBar(props: TopBarProps): TemplateResult {
  const { title, saveState, narrow, sheet, trying, saving, resize } = props;
  return html`<header class="top-bar">
    <button class="recipe-title" type="button" aria-label="${title || 'Untitled recipe'}. Open another recipe" aria-expanded=${sheet === 'open'} @click=${props.openRecipes}>
      <span class="recipe-name"><strong>${title || 'Untitled recipe'}</strong>${icon('open')}</span><span class="save-state">${saveState}</span>
    </button>
    <span class="spring"></span>
    ${history(props)}
    ${resize ? iconButton(resize.expanded ? 'collapse' : 'expand', resize.expanded ? 'Smaller' : 'Full screen', resize.toggle) : nothing}
    ${narrow
      ? iconButton('export', 'Export', props.showExport)
      : html`<button class="button" type="button" aria-pressed=${trying} @click=${props.toggleTry}>${trying ? 'Keep editing' : 'Try it'}</button>
        <button class="button" type="button" aria-expanded=${sheet === 'export'} @click=${props.showExport}>Export</button>`}
    <button class="button primary" type="button" aria-expanded=${sheet === 'save'} ?disabled=${saving} @click=${props.save}>${saveLabel(props)}</button>
  </header>`;
}
