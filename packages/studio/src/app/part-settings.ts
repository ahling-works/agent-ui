import { html, nothing, type TemplateResult } from 'lit';
import type { CompositionIssue, CompositionNode } from '@ahling_dev/agent-ui-core/recipes';
import type { Field } from './fields.js';
import { icon, type IconName } from './icons.js';
import { partLabel } from './parts.js';
import { fieldList, type SettingChange } from './settings-view.js';
import type { FieldWriting } from './write-view.js';

/** The settings of the selected part, with what it does not use yet folded away. */

const OPEN_SETTINGS = 6;

export type PartAction = { readonly icon: IconName; readonly label: string; readonly run: () => void; readonly disabled?: boolean };

export type PartSettingsProps = {
  readonly node: CompositionNode;
  readonly fields: readonly Field[];
  readonly issues: readonly CompositionIssue[];
  readonly actions: readonly PartAction[];
  readonly showAll: boolean;
  readonly toggleAll: (open: boolean) => void;
  readonly change: SettingChange;
  readonly writing: FieldWriting;
  readonly writeBar: TemplateResult | typeof nothing;
  /** The part's id, place and state, after its own settings. */
  readonly element: TemplateResult | typeof nothing;
};

/** Only what this part already uses is open, so a part never starts as one long form. */
export function openFields(node: CompositionNode, fields: readonly Field[]): readonly Field[] {
  return fields.filter((field) => field.required || (node.props[field.name] !== undefined && node.props[field.name] !== false)).slice(0, OPEN_SETTINGS);
}

function generalIssues(issues: readonly CompositionIssue[]): readonly TemplateResult[] {
  return issues
    .filter((issue) => !issue.path || issue.path === '<root>')
    .map((issue) => html`<p class="field-issue" role="alert">${icon('attention')}${issue.message}</p>`);
}

function actionButton({ icon: name, label, run, disabled = false }: PartAction): TemplateResult {
  return html`<button class="icon-button" type="button" aria-label=${label} title=${label} ?disabled=${disabled} @click=${run}>${icon(name)}</button>`;
}

export function partSettings({ node, fields, issues, actions, showAll, toggleAll, change, writing, writeBar, element }: PartSettingsProps): TemplateResult {
  const main = openFields(node, fields);
  const rest = fields.filter((field) => !main.includes(field));
  const list = (shown: readonly Field[]) => fieldList({ idPrefix: `set-${node.id}`, fields: shown, values: node.props, issues, change, writing });
  return html`<header class="settings-head"><h2>${partLabel(node.component)}</h2><span class="part-actions">${actions.map(actionButton)}</span></header>
    <div class="settings-scroll">
      ${writeBar}
      ${generalIssues(issues)}
      ${list(main)}
      ${rest.length > 0 ? html`<details class="more-settings" ?open=${showAll} @toggle=${(event: Event) => toggleAll((event.target as HTMLDetailsElement).open)}>
        <summary>${rest.length === 1 ? '1 more setting' : `${rest.length} more settings`}</summary>${list(rest)}</details>` : nothing}
      ${element}
    </div>`;
}
