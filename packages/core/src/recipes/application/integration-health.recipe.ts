import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'integration-health',
  title: 'Integration health',
  summary: 'Connections to other systems with last sync, owner and status.',
  whenToUse: [
    'Use for integration health: whether connections to other systems work.',
    'It checks nothing itself. The host checks the connections and sends the result.',
  ],
  heading: 'Connections',
  scope: 'Production workspace',
  status: '1 needs attention',
  detail: 'Checked every five minutes.',
  records: [
    {
      id: 'accounting',
      title: 'Accounting',
      fields: [
        { label: 'Last sync', value: '10:42' },
        { label: 'Status', value: 'Connected' },
      ],
    },
    {
      id: 'mail',
      title: 'Mail',
      fields: [
        { label: 'Owner', value: 'IT' },
        { label: 'Status', value: 'Sign-in expired' },
      ],
    },
  ],
});
