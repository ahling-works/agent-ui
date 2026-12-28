import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './access-review.css?inline';

const STATE_COPY = workflowStateCopy('Access review', 'access grants');

@customElement('aui-access-review')
export class AccessReview extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const AccessReviewEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'AccessReview',
  tagName: 'aui-access-review',
  description:
    'List access grants under review, each with every field the host sends, such as access, owner, ' +
    'end date and status. The host decides on and changes the access.',
  props: workflowProps(
    {
      access: figure('The access granted.'),
      expires: figure('When the access ends, shown exactly as sent.'),
    },
    'The access grants in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Finance system',
      subtitle: 'Quarterly review',
      status: 'In review',
      detail: 'Remove access nobody can explain.',
      items: [
        { label: 'Payroll export', access: 'Read', owner: 'People team', expires: '2026-06-30', status: 'Keep' },
        { label: 'Old reporting account', access: 'Admin', status: 'No owner found' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-access-review`),
});

registerComponent(AccessReviewEntry);
