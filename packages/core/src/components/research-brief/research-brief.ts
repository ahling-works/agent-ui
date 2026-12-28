import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './research-brief.css?inline';

const STATE_COPY = workflowStateCopy('Research brief', 'research notes');

@customElement('aui-research-brief')
export class ResearchBrief extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const ResearchBriefEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ResearchBrief',
  tagName: 'aui-research-brief',
  description:
    'List the findings, sources and open questions of a research brief, each with its own detail, ' +
    'owner, date and status. The host supplies and checks the sources.',
  props: workflowProps(
    {
      source: figure('Where the finding comes from.'),
    },
    'The research notes in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Electric vans for city routes',
      subtitle: 'Desk research',
      status: 'Draft',
      detail: 'Range is enough for most routes under 120 km.',
      items: [
        { label: 'Finding', detail: 'Cold weather reduces range.', source: 'Fleet trial 2025' },
        { label: 'Open question', detail: 'Where would the vans charge at night?', owner: 'Facilities' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-research-brief`),
});

registerComponent(ResearchBriefEntry);
