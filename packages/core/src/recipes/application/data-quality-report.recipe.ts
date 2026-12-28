import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'data-quality-report',
  title: 'Data quality report',
  summary: 'Data checks with severity, affected rows, fix and owner.',
  whenToUse: [
    'Use for a data quality report: the problems a check found and how to correct them.',
    'The host runs the checks and decides the severity.',
  ],
  heading: 'Customer records',
  scope: 'Nightly check',
  status: '2 problems',
  detail: '48,200 rows checked.',
  records: [
    {
      id: 'missing-postcode',
      title: 'Missing postcode',
      fields: [
        { label: 'Severity', value: 'Medium' },
        { label: 'Rows', value: '312' },
        { label: 'Fix', value: 'Ask for it at the next order.' },
      ],
    },
    {
      id: 'duplicate-customer',
      title: 'Duplicate customer',
      fields: [
        { label: 'Severity', value: 'High' },
        { label: 'Rows', value: '14' },
        { label: 'Owner', value: 'Data team' },
      ],
    },
  ],
});
