import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'document-review',
  title: 'Document review',
  summary: 'Findings of a document review with owner, date and status.',
  whenToUse: [
    'Use for a document review: what a reviewer found in one document.',
    'The host opens the document and records any change to it.',
  ],
  heading: 'Tender response',
  scope: 'Version 4',
  status: 'Changes needed',
  detail: 'Reviewed against the tender rules.',
  records: [
    {
      id: 'missing-price-table',
      title: 'Missing price table',
      fields: [
        { label: 'Owner', value: 'Sales' },
        { label: 'Status', value: 'Open' },
      ],
    },
    {
      id: 'old-company-address',
      title: 'Old company address',
      note: 'Page 2',
      fields: [
        { label: 'Status', value: 'Fixed' },
      ],
    },
  ],
});
