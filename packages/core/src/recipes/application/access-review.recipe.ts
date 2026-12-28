import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'access-review',
  title: 'Access review',
  summary: 'Access grants under review with access level, owner, end date and status.',
  whenToUse: [
    'Use for an access review: who has access to a system, and whether they should keep it.',
    'It shows the grants only. The host decides on the access and changes it.',
  ],
  heading: 'Finance system',
  scope: 'Quarterly review',
  status: 'In review',
  detail: 'Remove access nobody can explain.',
  records: [
    {
      id: 'payroll-export',
      title: 'Payroll export',
      fields: [
        { label: 'Access', value: 'Read' },
        { label: 'Owner', value: 'People team' },
        { label: 'Expires', value: 'June 30, 2026' },
        { label: 'Status', value: 'Keep' },
      ],
    },
    {
      id: 'old-reporting-account',
      title: 'Old reporting account',
      fields: [
        { label: 'Access', value: 'Admin' },
        { label: 'Status', value: 'No owner found' },
      ],
    },
  ],
});
