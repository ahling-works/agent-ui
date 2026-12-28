import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './org-directory.css?inline';

const STATE_COPY = workflowStateCopy('Organization directory', 'directory entries');

@customElement('aui-org-directory')
export class OrgDirectory extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const OrgDirectoryEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'OrgDirectory',
  tagName: 'aui-org-directory',
  description:
    'List people and teams, each with every field the host sends, such as role, team and phone. It ' +
    'has no search: the host filters the list.',
  props: workflowProps(
    {
      role: figure('What the person or team does.'),
      team: figure('The team the person belongs to.'),
      phone: figure('The phone number or extension.'),
    },
    'The directory entries in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Facilities',
      subtitle: 'Head office',
      status: '2 teams',
      detail: 'Call reception outside office hours.',
      items: [
        { label: 'Reception', role: 'Visitors and post', phone: 'Extension 100' },
        { label: 'Building services', role: 'Heating, power and repairs', phone: 'Extension 140' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-org-directory`),
});

registerComponent(OrgDirectoryEntry);
