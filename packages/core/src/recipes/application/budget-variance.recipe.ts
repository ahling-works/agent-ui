import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'budget-variance',
  title: 'Budget variance',
  summary: 'Budget lines with budget, actual, variance and status.',
  whenToUse: [
    'Use for budget variance: planned and spent amounts for a few budget lines.',
    'The host calculates the variance and says whether it matters. For amounts people compare down a column, use LedgerTable.',
  ],
  heading: 'Marketing budget',
  scope: 'First quarter',
  status: 'Over budget',
  detail: 'Amounts in US dollars.',
  records: [
    {
      id: 'events',
      title: 'Events',
      fields: [
        { label: 'Budget', value: '20,000' },
        { label: 'Actual', value: '23,400' },
        { label: 'Variance', value: '+3,400' },
        { label: 'Status', value: 'Over' },
      ],
    },
    {
      id: 'print',
      title: 'Print',
      fields: [
        { label: 'Budget', value: '5,000' },
        { label: 'Actual', value: '4,100' },
        { label: 'Variance', value: '-900' },
        { label: 'Status', value: 'Under' },
      ],
    },
  ],
});
