import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'jobsite-daily-log',
  title: 'Jobsite daily log',
  summary: "Entries of a construction site's daily log, such as weather and crew.",
  whenToUse: [
    'Use for a jobsite daily log: what happened on a construction site on one day.',
    'The host records and stores the entries.',
  ],
  heading: 'Daily log',
  scope: 'Riverside site',
  status: 'Submitted',
  detail: 'Work stopped for one hour because of rain.',
  records: [
    {
      id: 'weather',
      title: 'Weather',
      note: 'Rain until 10:00, then dry.',
    },
    {
      id: 'crew-on-site',
      title: 'Crew on site',
      note: '14 people',
      fields: [
        { label: 'Owner', value: 'Site manager' },
      ],
    },
  ],
});
