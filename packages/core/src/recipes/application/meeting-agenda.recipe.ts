import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'meeting-agenda',
  title: 'Meeting agenda',
  summary: 'Agenda items in order with owner, length and decision.',
  whenToUse: [
    'Use for a meeting agenda: the items of one meeting in order.',
    'People cannot edit it here. The host saves changes and decisions.',
  ],
  heading: 'Weekly planning',
  scope: 'Tuesday 10:00',
  status: 'Agenda set',
  detail: 'Read the capacity report before the meeting.',
  records: [
    {
      id: 'capacity-for-april',
      title: 'Capacity for April',
      fields: [
        { label: 'Owner', value: 'Operations' },
        { label: 'Length', value: '15 minutes' },
      ],
    },
    {
      id: 'supplier-choice',
      title: 'Supplier choice',
      fields: [
        { label: 'Owner', value: 'Procurement' },
        { label: 'Decision', value: 'Needed today' },
      ],
    },
  ],
});
