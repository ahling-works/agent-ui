import { html, type StaticValue } from 'lit/static-html.js';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import type { CatalogElementProperty } from '../manifest.js';

const MAX_ITEMS = 200;
const MAX_LABEL = 200;
const MAX_PROSE = 2_000;

const text = (max: number, description: string) => limitedText().max(max).nullable().optional().describe(description);

/** A field that holds a figure: a number, or text when the host wants its own formatting. */
export const figure = (description: string) =>
  z.union([z.number(), limitedText().max(MAX_LABEL)]).nullable().optional().describe(description);

const NAME_FIELDS = {
  id: figure('Stable identity for the host. Shown only when the item has no other name.'),
  label: text(MAX_LABEL, 'What the item is called. Without it the item uses title, name, description or id.'),
  title: text(MAX_LABEL, 'Names the item when it has no label. Otherwise shown as a field.'),
  name: text(MAX_LABEL, 'Names the item when it has no label or title. Otherwise shown as a field.'),
  description: text(MAX_PROSE, 'Names the item when it has no label, title or name. Otherwise shown as a sentence about it.'),
};

const CONTEXT_FIELDS = {
  detail: text(MAX_PROSE, 'A sentence or two about the item.'),
  owner: text(MAX_LABEL, 'Who is responsible for the item.'),
  date: text(MAX_LABEL, 'The date of the item, shown exactly as sent.'),
  status: text(MAX_LABEL, 'The status of the item, in the words to show.'),
};

type ItemFields = Readonly<Record<string, z.ZodType>>;

/** A parsed item takes this order, so what the item is about comes before who and when. */
function itemSchema<const Fields extends ItemFields>(fields: Fields) {
  return z.union([limitedText().max(MAX_PROSE), z.looseObject({ ...NAME_FIELDS, ...fields, ...CONTEXT_FIELDS })]).nullable();
}

/** Said once for every component, because their descriptions promise every field of an item. */
const ID_NOTE =
  "An item's id is for the host and is not shown when the item has another name. " +
  'To show it, send it as the label or under another field name.';

/** The props of a workflow component whose items carry `fields` beside the shared ones. */
export function workflowProps<const Fields extends ItemFields>(fields: Fields, items: string) {
  return z.object({
    title: limitedText().max(MAX_LABEL).optional().describe('The heading. Without it no heading is shown.'),
    subtitle: limitedText().max(MAX_LABEL).optional().describe('A line under the heading, such as a scope or a reference.'),
    status: limitedText().max(MAX_LABEL).optional().describe('The status of the whole surface, in the words to show.'),
    owner: limitedText().max(MAX_LABEL).optional().describe('Who is responsible for the whole surface.'),
    date: limitedText().max(MAX_LABEL).optional().describe('The date of the whole surface, shown exactly as sent.'),
    detail: limitedText().max(MAX_PROSE).optional().describe('A short paragraph above the items.'),
    value: z.number().optional().describe('A number to show, alone or as progress towards target.'),
    target: z.number().optional().describe('What value is measured against. A target above 0 also draws a bar.'),
    items: z.array(itemSchema(fields)).max(MAX_ITEMS).optional().describe(`${items} ${ID_NOTE}`),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once there is something to show.'),
  });
}

const ELEMENT_PROPERTIES: readonly CatalogElementProperty[] = [
  { name: 'title', kind: 'string' },
  { name: 'subtitle', kind: 'string' },
  { name: 'status', kind: 'string' },
  { name: 'owner', kind: 'string' },
  { name: 'date', kind: 'string' },
  { name: 'detail', kind: 'string' },
  { name: 'value', kind: 'number' },
  { name: 'target', kind: 'number' },
  { name: 'items', kind: 'json' },
  { name: 'state', kind: 'string' },
];

/** The part of a catalog entry that every workflow component shares. */
export const WORKFLOW_ENTRY = {
  props: workflowProps(
    {},
    'The entries in the order to show them: text, or an object. Every readable field of an object is shown with its name.',
  ),
  elementProperties: ELEMENT_PROPERTIES,
  events: {
    ItemSelected: {
      browserName: 'aui-item-selected',
      description: 'Report that a person selected one item. The host decides what happens next.',
      detail: z.object({
        item: z
          .union([z.string(), z.looseObject({})])
          .describe('The selected item, exactly as the host sent it.'),
      }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'title', 'subtitle', 'status', 'detail', 'items', 'state', 'state-glyph', 'state-action'],
  personalization: null,
} as const;

type WorkflowRenderArgs = {
  readonly props: z.output<typeof WORKFLOW_ENTRY.props>;
  readonly children: (id: string) => unknown;
  readonly dispatch?: (detail: z.output<typeof WORKFLOW_ENTRY.events.ItemSelected.detail>) => void;
};

/** The catalog renderer for the workflow element with this tag. */
export function workflowRenderer(tag: StaticValue) {
  return ({ props, children, dispatch }: WorkflowRenderArgs): unknown => html`
    <${tag}
      .title=${props.title ?? ''}
      .subtitle=${props.subtitle ?? ''}
      .status=${props.status ?? ''}
      .owner=${props.owner ?? ''}
      .date=${props.date ?? ''}
      .detail=${props.detail ?? ''}
      .value=${props.value}
      .target=${props.target}
      .items=${props.items ?? []}
      state=${String(props.state ?? 'ready')}
      @aui-item-selected=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</${tag}>
  `;
}
