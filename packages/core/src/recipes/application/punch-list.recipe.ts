import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'punch-list',
  title: 'Punch list',
  summary: 'Defects to fix before handover with owner, date and status.',
  whenToUse: [
    'Use for a punch list: the defects found in a walkthrough.',
    'The host assigns the work and records when it is done.',
  ],
  heading: 'Punch list',
  scope: 'Level 2',
  status: '2 open',
  detail: 'Walkthrough with the client.',
  records: [
    {
      id: 'door-204-does-not-close',
      title: 'Door 204 does not close',
      fields: [
        { label: 'Owner', value: 'Joinery' },
        { label: 'Date', value: 'March 18, 2026' },
        { label: 'Status', value: 'Open' },
      ],
    },
    {
      id: 'scratched-window-room-210',
      title: 'Scratched window, room 210',
      fields: [
        { label: 'Owner', value: 'Glazing' },
        { label: 'Status', value: 'Ordered' },
      ],
    },
  ],
});
