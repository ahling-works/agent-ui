import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './notification-preferences.css?inline';

const STATE_COPY = workflowStateCopy('Notification preferences', 'notification settings');

@customElement('aui-notification-preferences')
export class NotificationPreferences extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const NotificationPreferencesEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'NotificationPreferences',
  tagName: 'aui-notification-preferences',
  description:
    'List notification settings, each with every field the host sends, such as channel and ' +
    'urgency. It shows the current choice and changes nothing: use Toggle or Select for the ' +
    'controls.',
  props: workflowProps(
    {
      channel: figure('Where the notification is sent.'),
      urgency: figure('How soon it is sent.'),
    },
    'The notification settings in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Notifications',
      subtitle: 'Your account',
      status: 'Quiet hours on',
      detail: 'Quiet hours are from 18:00 to 08:00.',
      items: [
        { label: 'Approvals', channel: 'Phone and email', urgency: 'Right away' },
        { label: 'Weekly summary', channel: 'Email', urgency: 'Monday morning' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-notification-preferences`),
});

registerComponent(NotificationPreferencesEntry);
