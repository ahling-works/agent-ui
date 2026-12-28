import { defineRecipe } from '../define.js';

export const recipe = defineRecipe({
  name: 'review-queue',
  title: 'Document review queue',
  summary: 'Choose a review team and see how many documents are waiting.',
  group: 'application',
  category: 'data',
  uses: ['aui-heading', 'aui-section', 'aui-select', 'aui-stack', 'aui-stat-tile'],
  variants: [
    {
      name: 'default',
      fit: { placements: ['inline', 'pane', 'full-width'] },
      html: `<aui-section id="root">
  <aui-stack id="content">
    <aui-heading id="title"></aui-heading>
    <aui-select id="team"></aui-select>
    <aui-stat-tile id="count"></aui-stat-tile>
  </aui-stack>
</aui-section>`,
      data: {
        root: { label: 'Review queue', state: 'ready' },
        content: { gap: '3', state: 'ready' },
        title: { text: 'Review queue', headingLevel: 'h2', rank: 'section', state: 'ready' },
        team: {
          label: 'Review team',
          size: 'lg',
          value: 'operations',
          options: [
            { value: 'operations', label: 'Operations' },
            { value: 'finance', label: 'Finance' },
            { value: 'research', label: 'Research' },
          ],
          state: 'ready',
        },
        count: { label: 'Documents awaiting review', value: 12, caption: 'Operations', state: 'ready' },
      },
    },
  ],
  states: ['ready', 'loading'],
  whenToUse: ['Use for a document review queue: a person selects a team and reads the review count. The host handles the team change and updates the count.'],
});
