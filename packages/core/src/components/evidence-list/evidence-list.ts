import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './evidence-list.css?inline';

const STATE_COPY = workflowStateCopy('Evidence list', 'evidence');

@customElement('aui-evidence-list')
export class EvidenceList extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const EvidenceListEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'EvidenceList',
  tagName: 'aui-evidence-list',
  description:
    'List pieces of evidence, each with every field the host sends, such as source, date and ' +
    'review status. The host stores the files and keeps the record of who handled them.',
  props: workflowProps(
    {
      source: figure('Where the evidence came from.'),
    },
    'The evidence in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Evidence',
      subtitle: 'Case 26-118',
      status: '2 items',
      detail: 'Collected during the site visit.',
      items: [
        { label: 'Photo of the loading dock', source: 'Site visit', date: '2026-01-08', status: 'Reviewed' },
        { label: 'Delivery log', source: 'Warehouse office', status: 'Not reviewed' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-evidence-list`),
});

registerComponent(EvidenceListEntry);
