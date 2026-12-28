import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, flag, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './form-builder.css?inline';

const STATE_COPY = workflowStateCopy('Form outline', 'form fields');

@customElement('aui-form-builder')
export class FormBuilder extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const FormBuilderEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'FormBuilder',
  tagName: 'aui-form-builder',
  description:
    'List the fields planned for a form, each with every property the host sends, such as type and ' +
    'whether it is required. It shows the outline and builds nothing: use AgentForm for a form ' +
    'people fill in.',
  props: workflowProps(
    {
      type: figure('The kind of field, such as text or date.'),
      required: flag('Whether people must fill in the field.'),
    },
    'The form fields in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Visitor form',
      subtitle: 'Reception',
      status: 'Draft',
      detail: 'Three questions, one page.',
      items: [
        { label: 'Full name', type: 'Text', required: 'Yes' },
        { label: 'Visit date', type: 'Date', required: 'Yes' },
        { label: 'Car registration', type: 'Text', required: 'No' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-form-builder`),
});

registerComponent(FormBuilderEntry);
