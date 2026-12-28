import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './policy-acknowledgment.css?inline';

const STATE_COPY = workflowStateCopy('Policy acknowledgment', 'policy acknowledgments');

@customElement('aui-policy-acknowledgment')
export class PolicyAcknowledgment extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const PolicyAcknowledgmentEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'PolicyAcknowledgment',
  tagName: 'aui-policy-acknowledgment',
  description:
    'List policies and whether each was acknowledged, with its own detail, owner, date and status. ' +
    'It does not collect an acknowledgment: put that control in host-owned content.',
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Information security policy',
      subtitle: 'Version 5',
      status: 'Not acknowledged',
      detail: 'Applies to everyone with a company laptop.',
      items: [
        { label: 'Password rules', detail: 'Changed in this version.' },
        { label: 'Working from home', detail: 'No change.' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-policy-acknowledgment`),
});

registerComponent(PolicyAcknowledgmentEntry);
