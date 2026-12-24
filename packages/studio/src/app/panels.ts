import { html, type TemplateResult } from 'lit';
import { icon, type IconName } from './icons.js';

/** Moving between the builder's panels: tabs beside the recipe, or a bar under it where there is no room beside. */

export type Panel = 'parts' | 'outline' | 'settings' | 'theme';

const LABELS: Readonly<Record<Panel, string>> = { parts: 'Parts', outline: 'Outline', settings: 'Settings', theme: 'Theme' };

export type TabsProps = { readonly panels: readonly Panel[]; readonly current: Panel; readonly pick: (panel: Panel) => void };

export function panelTabs({ panels, current, pick }: TabsProps): TemplateResult {
  return html`<div class="tabs" role="tablist">${panels.map((panel) => html`
    <button type="button" role="tab" data-tab=${panel} aria-selected=${panel === current} @click=${() => pick(panel)}>${LABELS[panel]}</button>`)}</div>`;
}

export type BottomBarProps = {
  readonly panels: readonly Panel[];
  /** The panel whose drawer is open, if one is. */
  readonly open: Panel | undefined;
  readonly trying: boolean;
  readonly toggle: (panel: Panel) => void;
  readonly toggleTry: () => void;
};

export function bottomBar({ panels, open, trying, toggle, toggleTry }: BottomBarProps): TemplateResult {
  if (trying) return html`<nav class="bottom-bar" aria-label="Trying the recipe"><button class="button" type="button" @click=${toggleTry}>Keep editing</button></nav>`;
  const item = (name: IconName, label: string, run: () => void, expanded?: boolean) => html`
    <button class="bar-item" type="button" data-tab=${name} aria-expanded=${expanded === undefined ? 'false' : String(expanded)} @click=${run}>${icon(name)}<span>${label}</span></button>`;
  return html`<nav class="bottom-bar" aria-label="Tools">
    ${panels.map((panel) => item(panel, LABELS[panel], () => toggle(panel), panel === open))}
    ${item('try', 'Try it', toggleTry)}
  </nav>`;
}
