import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './vitals-panel.css?inline';

const STATE_COPY = workflowStateCopy('Vital signs', 'vital signs');

@customElement('aui-vitals-panel')
export class VitalsPanel extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const VitalsPanelEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'VitalsPanel',
  tagName: 'aui-vitals-panel',
  description:
    'List vital-sign readings, each with every field the host sends, such as reading, unit and ' +
    "time. Shows exactly what the host sends, in the host's order, and judges none of it. It marks " +
    'no reading as normal or abnormal and draws no trend.',
  props: workflowProps(
    {
      reading: figure('The measured value, exactly as recorded.'),
      unit: figure('The unit of the reading, when the reading does not include it.'),
    },
    'The vital signs in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Vital signs',
      subtitle: 'Bed 12',
      status: 'Latest set',
      detail: 'Taken at rest.',
      items: [
        { label: 'Heart rate', reading: '72 beats per minute', date: '2026-03-12T08:30Z' },
        { label: 'Blood pressure', reading: '118/76 mmHg', date: '2026-03-12T08:30Z' },
        { label: 'Temperature', reading: '36.80 °C', date: '2026-03-12T08:30Z' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-vitals-panel`),
});

registerComponent(VitalsPanelEntry);
