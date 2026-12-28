import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'automation-run',
  title: 'Automation run',
  summary: 'Steps of one automation run with output and status.',
  whenToUse: [
    'Use for an automation run: what each step did and where the run stopped.',
    'The host runs, stops and retries the automation.',
  ],
  heading: 'Nightly import',
  scope: 'Run 318',
  status: 'Failed',
  detail: 'Stopped at the second step.',
  records: [
    {
      id: 'download-the-file',
      title: 'Download the file',
      fields: [
        { label: 'Output', value: '1,204 rows' },
        { label: 'Status', value: 'Finished' },
      ],
    },
    {
      id: 'check-the-rows',
      title: 'Check the rows',
      note: 'Row 87 has no customer number.',
      fields: [
        { label: 'Status', value: 'Failed' },
      ],
    },
  ],
});
