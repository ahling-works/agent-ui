import { css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { renderTable } from '../../workflow/table.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { tableStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './approval-matrix.css?inline';

const STATE_COPY = workflowStateCopy('Approval matrix', 'approvals');

/** A table with one row per item and one column per field. */
@customElement('aui-approval-matrix')
export class ApprovalMatrix extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, tableStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderTable(this, rows, 'Request', this.surfaceName);
  }
}

export const ApprovalMatrixEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ApprovalMatrix',
  tagName: 'aui-approval-matrix',
  description:
    'Show approvals as a table: one row per request and one column per field except id, such ' +
    'as one field per approver with their answer. It only shows answers. Collect consent in ' +
    'controls the host owns.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Spending approvals',
      subtitle: 'Over 10,000 US dollars',
      status: '2 open',
      detail: 'Both approvers must agree.',
      items: [
        { label: 'New forklift', department_head: 'Approved', finance: 'Waiting' },
        { label: 'Office lease', department_head: 'Approved', finance: 'Declined' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-approval-matrix`),
});

registerComponent(ApprovalMatrixEntry);
