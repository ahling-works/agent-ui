import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'care-plan',
  title: 'Care plan',
  summary: 'Goals and actions of a care plan with owner, date and status.',
  whenToUse: [
    'Use for a care plan: the goals of one patient in the order the host sends.',
    'It judges nothing. The host supplies the plan and saves any change to it.',
  ],
  heading: 'Care plan',
  scope: 'Recovery at home',
  status: 'Active',
  detail: 'Reviewed with the patient on the ward.',
  records: [
    {
      id: 'walk-50-metres-unaided',
      title: 'Walk 50 metres unaided',
      fields: [
        { label: 'Owner', value: 'Physiotherapy' },
        { label: 'Date', value: 'March 20, 2026' },
        { label: 'Status', value: 'In progress' },
      ],
    },
    {
      id: 'manage-own-dressing',
      title: 'Manage own dressing',
      fields: [
        { label: 'Owner', value: 'District nursing' },
        { label: 'Status', value: 'Not started' },
      ],
    },
  ],
});
