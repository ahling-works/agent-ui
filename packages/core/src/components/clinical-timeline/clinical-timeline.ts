import { css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { renderTimeline } from '../../workflow/timeline.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import type { WorkflowRow } from '../../workflow/items.js';
import { timelineStyles, workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './clinical-timeline.css?inline';

const STATE_COPY = workflowStateCopy('Clinical timeline', 'clinical events');

/** An ordered timeline, each item beside its date. */
@customElement('aui-clinical-timeline')
export class ClinicalTimeline extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, timelineStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderTimeline(this, rows);
  }
}

export const ClinicalTimelineEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ClinicalTimeline',
  tagName: 'aui-clinical-timeline',
  description:
    'Show encounters, tests and treatments as an ordered timeline, each beside its date. Shows ' +
    "exactly what the host sends, in the host's order, and judges none of it. The host sorts the " +
    'events. An event without a date says so.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Clinical history',
      subtitle: 'Last six months',
      status: 'Partial record',
      detail: 'Records from other hospitals are not included.',
      items: [
        { label: 'Knee X-ray', date: '2026-01-09', detail: 'No fracture reported.', owner: 'Radiology' },
        { label: 'Physiotherapy started', date: '2026-01-20', owner: 'Physiotherapy' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-clinical-timeline`),
});

registerComponent(ClinicalTimelineEntry);
