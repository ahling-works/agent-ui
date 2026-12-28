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
import styles from './case-timeline.css?inline';

const STATE_COPY = workflowStateCopy('Case timeline', 'case events');

/** An ordered timeline, each item beside its date. */
@customElement('aui-case-timeline')
export class CaseTimeline extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, timelineStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  protected override renderItems(rows: readonly WorkflowRow[]): TemplateResult {
    return renderTimeline(this, rows);
  }
}

export const CaseTimelineEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'CaseTimeline',
  tagName: 'aui-case-timeline',
  description:
    'Show filings, hearings and milestones as an ordered timeline, each beside its date. Shows ' +
    "exactly what the host sends, in the host's order, and judges none of it. The host sorts the " +
    'events and calculates deadlines. An event without a date says so.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Case 26-118',
      subtitle: 'District court',
      status: 'Pending',
      detail: 'Dates are court dates.',
      items: [
        { label: 'Complaint filed', date: '2026-01-15', status: 'Filed' },
        { label: 'First hearing', date: '2026-04-21', owner: 'Litigation team', status: 'Scheduled' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-case-timeline`),
});

registerComponent(CaseTimelineEntry);
