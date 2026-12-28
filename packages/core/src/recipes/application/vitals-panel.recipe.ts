import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'vitals-panel',
  title: 'Vitals panel',
  summary: 'Vital sign readings with unit and time, exactly as recorded.',
  whenToUse: [
    'Use for a vitals panel: the vital signs of one patient. Send each reading with its unit, exactly as recorded.',
    'It marks no reading as normal or abnormal and draws no trend.',
  ],
  heading: 'Vital signs',
  scope: 'Bed 12',
  status: 'Latest set',
  detail: 'Taken at rest.',
  records: [
    {
      id: 'heart-rate',
      title: 'Heart rate',
      fields: [
        { label: 'Reading', value: '72' },
        { label: 'Unit', value: 'beats per minute' },
        { label: 'Time', value: 'March 12, 2026, 08:30' },
      ],
    },
    {
      id: 'blood-pressure',
      title: 'Blood pressure',
      fields: [
        { label: 'Reading', value: '118/76' },
        { label: 'Unit', value: 'mmHg' },
        { label: 'Time', value: 'March 12, 2026, 08:30' },
      ],
    },
    {
      id: 'temperature',
      title: 'Temperature',
      fields: [
        { label: 'Reading', value: '36.80' },
        { label: 'Unit', value: '°C' },
        { label: 'Time', value: 'March 12, 2026, 08:30' },
      ],
    },
  ],
});
