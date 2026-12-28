import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, prose, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './data-quality-report.css?inline';

const STATE_COPY = workflowStateCopy('Data quality report', 'data checks');

@customElement('aui-data-quality-report')
export class DataQualityReport extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const DataQualityReportEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'DataQualityReport',
  tagName: 'aui-data-quality-report',
  description:
    'List data checks, each with every field the host sends, such as severity, affected rows and ' +
    'fix. The host runs the checks and decides the severity.',
  props: workflowProps(
    {
      severity: figure('How serious the problem is, decided by the host.'),
      rows: figure('How many rows are affected.'),
      fix: prose('How to correct the problem.'),
    },
    'The data checks in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Customer records',
      subtitle: 'Nightly check',
      status: '2 problems',
      detail: '48,200 rows checked.',
      items: [
        { label: 'Missing postcode', severity: 'Medium', rows: 312, fix: 'Ask for it at the next order.' },
        { label: 'Duplicate customer', severity: 'High', rows: 14, owner: 'Data team' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-data-quality-report`),
});

registerComponent(DataQualityReportEntry);
