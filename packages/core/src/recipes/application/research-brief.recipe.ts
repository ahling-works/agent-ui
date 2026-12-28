import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'research-brief',
  title: 'Research brief',
  summary: 'Findings and open questions of a research brief with their source.',
  whenToUse: [
    'Use for a research brief: what was found, where it comes from and what is still open.',
    'The host supplies and checks the sources.',
  ],
  heading: 'Electric vans for city routes',
  scope: 'Desk research',
  status: 'Draft',
  detail: 'Range is enough for most routes under 120 km.',
  records: [
    {
      id: 'finding',
      title: 'Finding',
      note: 'Cold weather reduces range.',
      fields: [
        { label: 'Source', value: 'Fleet trial 2025' },
      ],
    },
    {
      id: 'open-question',
      title: 'Open question',
      note: 'Where would the vans charge at night?',
      fields: [
        { label: 'Owner', value: 'Facilities' },
      ],
    },
  ],
});
