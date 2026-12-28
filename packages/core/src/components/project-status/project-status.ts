import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './project-status.css?inline';

const STATE_COPY = workflowStateCopy('Project status', 'project updates');

@customElement('aui-project-status')
export class ProjectStatus extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const ProjectStatusEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'ProjectStatus',
  tagName: 'aui-project-status',
  description:
    'List the risks, milestones and next steps of a project, each with its own detail, owner, date ' +
    'and status. The host decides the status of the project and of each entry.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Store opening',
      subtitle: 'Week 11',
      status: 'At risk',
      detail: 'The floor delivery is one week late.',
      items: [
        { label: 'Floor delivery', date: '2026-03-24', owner: 'Site manager', status: 'Late' },
        { label: 'Hire opening team', owner: 'People team', status: 'On track' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-project-status`),
});

registerComponent(ProjectStatusEntry);
