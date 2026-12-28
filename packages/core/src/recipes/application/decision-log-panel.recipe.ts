import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'decision-log-panel',
  title: 'Decision log panel',
  summary: 'Decisions with reason, owner and date.',
  whenToUse: [
    'Use for a decision log panel: a few decisions beside other work.',
    'The host keeps the record. To group decisions or link them to evidence, use DecisionLog.',
  ],
  heading: 'Decisions',
  scope: 'Store opening',
  status: '2 recorded',
  detail: 'Newest first.',
  records: [
    {
      id: 'open-one-week-later',
      title: 'Open one week later',
      fields: [
        { label: 'Reason', value: 'The floor arrives late.' },
        { label: 'Owner', value: 'Steering group' },
        { label: 'Date', value: 'March 12, 2026' },
      ],
    },
    {
      id: 'keep-the-current-supplier',
      title: 'Keep the current supplier',
      fields: [
        { label: 'Owner', value: 'Procurement' },
        { label: 'Date', value: 'March 3, 2026' },
      ],
    },
  ],
});
