import { html, nothing, type TemplateResult } from 'lit';
import type { CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import { humanize, type Field } from './fields.js';
import { fieldList, type SettingChange } from './settings-view.js';

/** What a part is to the recipe around it: its id, the place it takes in its parent, and the state it is shown in. */

type Slot = NonNullable<CompositionNode['slot']>;

export type ElementSettingsProps = {
  readonly node: CompositionNode;
  /** The named places its parent has. */
  readonly slots: readonly string[];
  readonly state: Field | undefined;
  /** Returns false when the id cannot be used, and the old one stays. */
  readonly rename: (to: string) => boolean;
  readonly place: (slot: Slot | null) => void;
  readonly change: SettingChange;
};

const typed = (event: Event) => (event.target as HTMLInputElement | HTMLSelectElement).value;

function idField({ node, rename }: ElementSettingsProps): TemplateResult {
  // Taken when the typing is done: half an id is another part's as often as not.
  const apply = (event: Event) => {
    if (!rename(typed(event).trim())) (event.target as HTMLInputElement).value = node.id;
  };
  return html`<div class="field"><span class="field-head"><label for="element-id">ID</label></span>
    <input class="input code" id="element-id" maxlength="64" spellcheck="false" autocomplete="off" .value=${node.id} @change=${apply}></div>`;
}

function slotField({ node, slots, place }: ElementSettingsProps): TemplateResult {
  const all = node.slot && !slots.includes(node.slot) ? [node.slot, ...slots] : slots;
  return html`<div class="field"><span class="field-head"><label for="element-slot">Place in its parent</label></span>
    <select class="input" id="element-slot" @change=${(event: Event) => place(typed(event) as Slot || null)}>
      <option value="" .selected=${node.slot === undefined}>Main content</option>
      ${all.map((slot) => html`<option value=${slot} .selected=${slot === node.slot}>${humanize(slot)}</option>`)}
    </select></div>`;
}

export function elementSettings(props: ElementSettingsProps): TemplateResult | typeof nothing {
  const { node, slots, state, change } = props;
  const inner = node.id !== 'root';
  if (!inner && !state) return nothing;
  return html`<details class="more-settings"><summary>Element</summary><div class="fields">
    ${inner ? idField(props) : nothing}
    ${inner && (slots.length > 0 || node.slot) ? slotField(props) : nothing}
    ${state ? fieldList({ idPrefix: `element-${node.id}`, fields: [state], values: node.props, issues: [], change }) : nothing}
  </div></details>`;
}
