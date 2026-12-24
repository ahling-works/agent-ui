const columns = [
  { key: 'document', label: 'Document' },
  { key: 'review', label: 'Review status' },
];
const rows = [
  { id: 'field-guide', document: 'Field guide', review: 'Ready' },
  { id: 'retention-plan', document: 'Retention plan', review: 'In review' },
  { id: 'release-notes', document: 'Release notes', review: 'Queued' },
];
const archiveReading = '72 of 100 GB used';

export const chatWidgets = [
  {
    component: 'Meter',
    name: 'show_demo_storage_meter',
    description: 'Show the archive storage reading from the Agent UI demo fixture.',
    text: `Demo archive storage: ${archiveReading}.`,
    props: { label: 'Demo archive storage', value: 72, max: 100, reading: archiveReading, state: 'ready' },
  },
  {
    component: 'DataGrid',
    name: 'show_demo_review_table',
    description: 'Show the three documents in the Agent UI demo review queue.',
    text: ['Demo review queue', ...rows.map(row => `${row.document}: ${row.review}`)].join('\n'),
    props: { label: 'Demo review queue', columns, rows, rowKey: 'id', state: 'ready' },
  },
];
