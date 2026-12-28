import { css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { renderTable } from '../../workflow/table.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { tableStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './ledger-table.css?inline';

const STATE_COPY = workflowStateCopy('Ledger', 'ledger entries');

/** A table with one row per item and one column per field. */
@customElement('aui-ledger-table')
export class LedgerTable extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, tableStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderTable(this, rows, 'Entry', this.surfaceName);
  }
}

export const LedgerTableEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'LedgerTable',
  tagName: 'aui-ledger-table',
  description:
    'Show ledger entries as a table: one row per entry and one column per field except id, such ' +
    'as date, account, amount and status. Amounts appear exactly as sent. It adds no totals, ' +
    'sorting or paging: use DataGrid for those.',
  props: workflowProps(
    {
      account: figure('The account the entry belongs to.'),
      amount: figure('The amount, shown exactly as sent. Send text to include separators or a currency.'),
    },
    'The ledger entries in the order to show them. Every other field becomes a column too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Operating account',
      subtitle: 'March 2026',
      status: 'Open period',
      detail: 'Amounts in US dollars.',
      items: [
        { label: 'INV-1042', date: '2026-03-02', account: '4000 Sales', amount: '1,250.00', status: 'Posted' },
        { label: 'PAY-0311', date: '2026-03-04', account: '6100 Rent', amount: '-900.00', status: 'Pending' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-ledger-table`),
});

registerComponent(LedgerTableEntry);
