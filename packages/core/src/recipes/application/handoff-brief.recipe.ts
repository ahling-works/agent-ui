import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'handoff-brief',
  title: 'Handoff brief',
  summary: 'What the next person or team needs to take over, with owner and status.',
  whenToUse: [
    'Use for a handoff brief: open work for the next person, team or agent.',
    'The host sends the handoff and records who accepted it.',
  ],
  heading: 'Evening handoff',
  scope: 'Support desk',
  status: 'Ready',
  detail: 'Two customers expect a call today.',
  records: [
    {
      id: 'call-the-bakery-about-its-refund',
      title: 'Call the bakery about its refund',
      fields: [
        { label: 'Owner', value: 'Evening team' },
        { label: 'Status', value: 'Open' },
      ],
    },
    {
      id: 'printer-on-floor-2',
      title: 'Printer on floor 2',
      note: 'Spare part ordered.',
      fields: [
        { label: 'Status', value: 'Waiting' },
      ],
    },
  ],
});
