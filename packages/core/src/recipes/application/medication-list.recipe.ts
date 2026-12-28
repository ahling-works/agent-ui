import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'medication-list',
  title: 'Medication list',
  summary: 'Medications with dose, route, schedule and status, exactly as recorded.',
  whenToUse: [
    'Use for a medication list: what one patient takes. Send each dose with its unit, exactly as prescribed.',
    'It judges nothing and checks no doses or interactions. The host supplies and checks the record.',
  ],
  heading: 'Medications',
  scope: 'On admission',
  status: 'Not yet reconciled',
  detail: 'As recorded in the referral letter.',
  records: [
    {
      id: 'metformin',
      title: 'Metformin',
      fields: [
        { label: 'Dose', value: '500 mg' },
        { label: 'Route', value: 'By mouth' },
        { label: 'Schedule', value: 'Twice a day with food' },
        { label: 'Status', value: 'Continue' },
      ],
    },
    {
      id: 'ibuprofen',
      title: 'Ibuprofen',
      fields: [
        { label: 'Dose', value: '200 mg' },
        { label: 'Route', value: 'By mouth' },
        { label: 'Schedule', value: 'As needed' },
        { label: 'Status', value: 'Stopped' },
      ],
    },
  ],
});
