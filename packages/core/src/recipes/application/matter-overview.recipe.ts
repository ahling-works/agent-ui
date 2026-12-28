import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'matter-overview',
  title: 'Matter overview',
  summary: 'Parties, deadlines and other facts of one legal matter.',
  whenToUse: [
    'Use for a matter overview: the main facts of one legal matter.',
    'The host supplies every fact and tracks the deadlines.',
  ],
  heading: 'Harbor lease dispute',
  scope: 'Matter 2026-014',
  status: 'Open',
  detail: 'Dispute over repairs at the end of a lease.',
  records: [
    {
      id: 'reply-due',
      title: 'Reply due',
      fields: [
        { label: 'Owner', value: 'Litigation team' },
        { label: 'Date', value: 'April 2, 2026' },
      ],
    },
    {
      id: 'opposing-party',
      title: 'Opposing party',
      note: 'Harbor Estates',
    },
  ],
});
