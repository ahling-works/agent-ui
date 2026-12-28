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
import styles from './production-board.css?inline';

const STATE_COPY = workflowStateCopy('Production board', 'production work');

/** Cards in columns, grouped by `status`. */
@customElement('aui-production-board')
export class ProductionBoard extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, boardStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderBoard(this, rows, 'status');
  }
}

export const ProductionBoardEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ProductionBoard',
  tagName: 'aui-production-board',
  description:
    'Show batches and work as cards in columns, one column per status, each card with its own ' +
    'detail, owner and date. The host sets each status and moves work by sending a new one. For ' +
    'dragging, use Kanban.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Line 3',
      subtitle: 'Morning shift',
      status: 'Running',
      detail: 'Changeover planned for 13:00.',
      items: [
        { label: 'Batch 881', status: 'Running', owner: 'Line 3' },
        { label: 'Batch 882', status: 'Waiting', detail: 'Missing labels.' },
        { label: 'Batch 880', status: 'Done' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-production-board`),
});

registerComponent(ProductionBoardEntry);
