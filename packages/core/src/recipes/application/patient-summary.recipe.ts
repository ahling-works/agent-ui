import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'patient-summary',
  title: 'Patient summary',
  summary: 'Facts a care team needs about one patient, exactly as recorded.',
  whenToUse: [
    'Use for a patient summary: the main facts about one patient in the order the host sends.',
    'It judges nothing. The host supplies and checks every fact.',
  ],
  heading: 'Patient summary',
  scope: 'Ward 4, bed 12',
  status: 'Admitted',
  detail: 'Admitted for observation after a fall at home.',
  records: [
    {
      id: 'allergy',
      title: 'Allergy',
      note: 'Penicillin',
      fields: [
        { label: 'Status', value: 'Confirmed' },
      ],
    },
    {
      id: 'mobility',
      title: 'Mobility',
      note: 'Walks with a frame',
      fields: [
        { label: 'Owner', value: 'Physiotherapy' },
      ],
    },
  ],
});
