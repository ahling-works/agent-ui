import { css, unsafeCSS } from 'lit';
import { customElement } from 'lit/decorators.js';
import { literal } from 'lit/static-html.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import type { SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { WORKFLOW_ENTRY, figure, workflowProps, workflowRenderer } from '../../workflow/entry.js';
import { workflowStyles } from '../../workflow/styles.js';
import { WorkflowSurface, workflowStateCopy } from '../../workflow/surface.js';
import styles from './knowledge-search.css?inline';

const STATE_COPY = workflowStateCopy('Knowledge results', 'search results');

@customElement('aui-knowledge-search')
export class KnowledgeSearch extends WorkflowSurface {
  static override styles = [stateStyles, workflowStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;
}

export const KnowledgeSearchEntry = defineComponent({
  ...WORKFLOW_ENTRY,
  name: 'KnowledgeSearch',
  tagName: 'aui-knowledge-search',
  description:
    'List knowledge results the host already found, each with every field it sends, such as source ' +
    'and date. It has no search box or filters: pair it with TextInput or FilterBar.',
  props: workflowProps(
    {
      source: figure('Where the result was found.'),
    },
    'The search results in the order to show them: text, or an object. Other readable fields are shown too.',
  ),
  states: STATE_COPY,
  preview: {
    props: {
      title: 'Travel policy',
      subtitle: 'Results from the staff handbook',
      status: '2 results',
      detail: 'Searched the handbook and the intranet.',
      items: [
        { label: 'Booking a train', detail: 'Book standard class up to three hours.', source: 'Staff handbook' },
        { label: 'Meals while travelling', detail: 'Rates by country.', source: 'Finance intranet' },
      ],
      state: 'ready',
    },
  },
  render: workflowRenderer(literal`aui-knowledge-search`),
});

registerComponent(KnowledgeSearchEntry);
