import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'portfolio-overview',
  title: 'Portfolio overview',
  summary: 'Initiatives with investment, outcome, owner and status.',
  whenToUse: [
    'Use for a portfolio overview: the initiatives of one portfolio.',
    'The host supplies and totals the figures.',
  ],
  heading: '2026 initiatives',
  scope: 'Operations portfolio',
  status: 'On plan',
  detail: 'Investment in US dollars.',
  records: [
    {
      id: 'warehouse-scanners',
      title: 'Warehouse scanners',
      fields: [
        { label: 'Investment', value: '80,000' },
        { label: 'Outcome', value: 'Fewer picking errors' },
        { label: 'Owner', value: 'Logistics' },
        { label: 'Status', value: 'Delivering' },
      ],
    },
    {
      id: 'supplier-portal',
      title: 'Supplier portal',
      fields: [
        { label: 'Investment', value: '45,000' },
        { label: 'Owner', value: 'Procurement' },
        { label: 'Status', value: 'Paused' },
      ],
    },
  ],
});
