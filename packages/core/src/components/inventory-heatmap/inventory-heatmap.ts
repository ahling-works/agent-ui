import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { fieldNumber, fieldText, type WorkflowRow } from '../../workflow/items.js';
import { tableStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import { renderFields, renderSelect } from '../../workflow/view.js';
import styles from './inventory-heatmap.css?inline';

const STATE_COPY = workflowStateCopy('Inventory heatmap', 'stock counts');
const NO_LOCATION = 'No location given';
const TINTS = 5;

const locationOf = (row: WorkflowRow): string => fieldText(row, 'location') || NO_LOCATION;

/** How dark a cell is, from 0 for nothing to 5 for the largest count shown. */
function tintOf(count: number | undefined, largest: number): number {
  if (count === undefined || count <= 0) return 0;
  return Math.ceil((count / largest) * TINTS);
}

/** A count sent as text has no tint. Left unsaid, it would read as a small one. */
function renderUntinted(rows: readonly WorkflowRow[]): TemplateResult | typeof nothing {
  const untinted = rows.filter((row) => fieldText(row, 'value') !== '' && fieldNumber(row, 'value') === undefined);
  if (untinted.length === 0) return nothing;
  const cells = untinted.map((row) => `${row.label} (${locationOf(row)})`).join(', ');
  return html`<p class="left-out" dir="auto">No tint, because the count was not sent as a number: ${cells}.</p>`;
}

/** Counts per item and location, as a table whose cells carry the number and a tint. */
@customElement('aui-inventory-heatmap')
export class InventoryHeatmap extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, tableStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  private renderCount(row: WorkflowRow, largest: number): TemplateResult {
    const count = fieldText(row, 'value') || 'No count given';
    return html`<div class="count" data-tint=${tintOf(fieldNumber(row, 'value'), largest)}>
      ${renderSelect(this, row, count)}${renderFields(row, ['location', 'value'])}
    </div>`;
  }

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    const largest = Math.max(...rows.map((row) => fieldNumber(row, 'value') ?? 0));
    const locations = [...new Set(rows.map(locationOf))];
    const names = [...new Set(rows.map(({ label }) => label))];
    const cell = (name: string, location: string) => {
      const found = rows.filter((row) => row.label === name && locationOf(row) === location);
      return found.length > 0
        ? html`<td>${found.map((row) => this.renderCount(row, largest))}</td>`
        : html`<td class="missing">Not given</td>`;
    };
    return html`<div class="table-scroll" part="items">
      <table class="counts" aria-label=${this.surfaceName}>
        <thead>
          <tr><th scope="col">Item</th>${locations.map((location) => html`<th scope="col" dir="auto">${location}</th>`)}</tr>
        </thead>
        <tbody>
          ${names.map(
            (name) => html`<tr><th scope="row" dir="auto">${name}</th>${locations.map((location) => cell(name, location))}</tr>`,
          )}
        </tbody>
      </table>
    </div>${renderUntinted(rows)}`;
  }
}

export const InventoryHeatmapEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'InventoryHeatmap',
  tagName: 'aui-inventory-heatmap',
  description:
    'Show stock as a grid: one row per item, one column per location, with the count as text in ' +
    'every cell. A darker tint means a larger count among the cells shown, never good or bad. Send ' +
    'label, location and value.',
  props: workflowProps(
    {
      location: figure('Where this count was taken. Each location becomes a column.'),
      value: figure('The count. Only a number is tinted. Text is shown without a tint.'),
    },
    'One entry per item and location. Entries with the same label share a row.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Stock by location',
      subtitle: 'Fasteners',
      status: 'Counted today',
      detail: 'Boxes on hand.',
      items: [
        { label: 'Bolts M8', location: 'Dock A', value: 120 },
        { label: 'Bolts M8', location: 'Dock B', value: 35 },
        { label: 'Washers', location: 'Dock A', value: 0 },
        { label: 'Washers', location: 'Dock B', value: 60 },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-inventory-heatmap`),
});

registerComponent(InventoryHeatmapEntry);
