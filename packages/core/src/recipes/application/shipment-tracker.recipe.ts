import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'shipment-tracker',
  title: 'Shipment tracker',
  summary: 'Milestones and exceptions of a shipment with date and status.',
  whenToUse: [
    'Use for a shipment tracker: how far one shipment is and what holds it up.',
    'The host supplies tracking updates. It draws no map.',
  ],
  heading: 'Shipment SH-2041',
  scope: 'Rotterdam to Leeds',
  status: 'In transit',
  detail: 'Two pallets.',
  records: [
    {
      id: 'left-the-warehouse',
      title: 'Left the warehouse',
      fields: [
        { label: 'Date', value: 'March 10, 2026' },
        { label: 'Status', value: 'Done' },
      ],
    },
    {
      id: 'customs',
      title: 'Customs',
      note: 'Waiting for one document.',
      fields: [
        { label: 'Status', value: 'Held' },
      ],
    },
  ],
});
