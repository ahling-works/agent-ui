import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'work-order-card',
  title: 'Work order card',
  summary: 'One work order and its steps with owner and status.',
  whenToUse: [
    'Use for a work order card: one work order and the steps to finish it.',
    'The host assigns the order and records progress.',
  ],
  heading: 'Replace pump seal',
  scope: 'Work order 4417',
  status: 'In progress',
  detail: 'Close the inlet valve before starting.',
  records: [
    {
      id: 'drain-the-pump',
      title: 'Drain the pump',
      fields: [
        { label: 'Status', value: 'Done' },
      ],
    },
    {
      id: 'fit-the-new-seal',
      title: 'Fit the new seal',
      fields: [
        { label: 'Owner', value: 'Maintenance' },
        { label: 'Status', value: 'Next' },
      ],
    },
  ],
});
