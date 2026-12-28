import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'safety-checklist',
  title: 'Safety checklist',
  summary: 'Safety checks with owner and result.',
  whenToUse: [
    'Use for a safety checklist: the results of an inspection.',
    'It is not a form, so people cannot tick or sign here. The host records the inspection and any sign-off.',
  ],
  heading: 'Scaffold inspection',
  scope: 'North face',
  status: 'Not signed off',
  detail: 'Check again after strong wind.',
  records: [
    {
      id: 'guard-rails-fitted',
      title: 'Guard rails fitted',
      fields: [
        { label: 'Status', value: 'Passed' },
      ],
    },
    {
      id: 'base-plates-level',
      title: 'Base plates level',
      fields: [
        { label: 'Owner', value: 'Scaffold crew' },
        { label: 'Status', value: 'Failed' },
      ],
    },
  ],
});
