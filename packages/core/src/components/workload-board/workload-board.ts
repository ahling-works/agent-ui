import { css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { renderBoard } from '../../workflow/board.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { boardStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './workload-board.css?inline';

const STATE_COPY = workflowStateCopy('Workload board', 'assigned work');

/** Cards in columns, grouped by `owner`. */
@customElement('aui-workload-board')
export class WorkloadBoard extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, boardStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderBoard(this, rows, 'owner');
  }
}

export const WorkloadBoardEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'WorkloadBoard',
  tagName: 'aui-workload-board',
  description:
    'Show work as cards in columns, one column per owner, each card with its own detail, date and ' +
    'status. The host assigns the work. It calculates no capacity and does not drag: use Kanban ' +
    'for dragging.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'This week',
      subtitle: 'Design team',
      status: 'Planned',
      detail: 'Leave Friday free for reviews.',
      items: [
        { label: 'Price list', owner: 'Print team', status: 'In progress' },
        { label: 'Store signs', owner: 'Print team', date: '2026-03-20' },
        { label: 'Website banner', owner: 'Web team', status: 'Not started' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-workload-board`),
});

registerComponent(WorkloadBoardEntry);
