import { defineRecipe, type Recipe } from './define.js';

/** One entry of a list: what it is called, then its named facts in reading order. */
type ListRecord = {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  readonly fields?: readonly { readonly label: string; readonly value: string }[];
};

type RecordListRecipeInput = {
  readonly name: string;
  readonly title: string;
  readonly summary: string;
  readonly whenToUse: readonly string[];
  /** What this one list is called, where it belongs, how it stands and what to know before reading it. */
  readonly heading: string;
  readonly scope: string;
  readonly status: string;
  readonly detail: string;
  readonly records: readonly ListRecord[];
};

/**
 * A named list for one line of work, over the general RecordList.
 *
 * These lists differ in their words, not in how they look or behave. The words
 * are data, so a list is a recipe and not a component of its own.
 */
export function defineRecordListRecipe(input: RecordListRecipeInput): Recipe {
  const { name, title, summary, whenToUse, heading, scope, status, detail, records } = input;
  return defineRecipe({
    name,
    title,
    summary,
    group: 'application',
    category: 'record-lists',
    uses: ['aui-heading', 'aui-record-list', 'aui-stack', 'aui-status-pill', 'aui-text', 'aui-wrap'],
    variants: [
      {
        name: 'default',
        fit: { placements: ['inline', 'pane', 'full-width'] },
        html: `<aui-stack id="root">
  <aui-heading id="heading"></aui-heading>
  <aui-wrap id="about">
    <aui-text id="scope"></aui-text>
    <aui-status-pill id="status"></aui-status-pill>
  </aui-wrap>
  <aui-text id="detail"></aui-text>
  <aui-record-list id="records"></aui-record-list>
</aui-stack>`,
        data: {
          root: { gap: '3', state: 'ready' },
          heading: { text: heading, headingLevel: 'h2', rank: 'section', state: 'ready' },
          about: { gap: '2', align: 'center', state: 'ready' },
          scope: { text: scope, tone: 'muted', state: 'ready' },
          status: { label: status, state: 'ready' },
          detail: { text: detail, state: 'ready' },
          records: { label: heading, records, state: 'ready' },
        },
      },
    ],
    states: ['ready', 'loading', 'empty', 'error'],
    whenToUse,
    alternatives: ['filtered-list', 'record-detail'],
  });
}
