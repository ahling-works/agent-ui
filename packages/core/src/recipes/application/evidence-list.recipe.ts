import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'evidence-list',
  title: 'Evidence list',
  summary: 'Pieces of evidence with source, date and review status.',
  whenToUse: [
    'Use for an evidence list: the evidence collected for one case.',
    'The host stores the files and keeps the record of who handled them.',
  ],
  heading: 'Evidence',
  scope: 'Case 26-118',
  status: '2 items',
  detail: 'Collected during the site visit.',
  records: [
    {
      id: 'photo-of-the-loading-dock',
      title: 'Photo of the loading dock',
      fields: [
        { label: 'Source', value: 'Site visit' },
        { label: 'Date', value: 'January 8, 2026' },
        { label: 'Status', value: 'Reviewed' },
      ],
    },
    {
      id: 'delivery-log',
      title: 'Delivery log',
      fields: [
        { label: 'Source', value: 'Warehouse office' },
        { label: 'Status', value: 'Not reviewed' },
      ],
    },
  ],
});
