import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'invoice-review',
  title: 'Invoice review',
  summary: 'Checks and exceptions on one invoice with their status.',
  whenToUse: [
    'Use for an invoice review: how one invoice compares with its order and delivery.',
    'The host matches the invoice and records any approval.',
  ],
  heading: 'Invoice 2087',
  scope: 'Northwind Paper',
  status: 'Needs review',
  detail: 'Total 1,480.00 US dollars, due in 14 days.',
  records: [
    {
      id: 'purchase-order',
      title: 'Purchase order',
      note: 'Matches PO-553.',
      fields: [
        { label: 'Status', value: 'Matched' },
      ],
    },
    {
      id: 'quantity',
      title: 'Quantity',
      note: '12 invoiced, 10 received.',
      fields: [
        { label: 'Status', value: 'Exception' },
      ],
    },
  ],
});
