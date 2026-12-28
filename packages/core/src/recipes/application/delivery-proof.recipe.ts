import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'delivery-proof',
  title: 'Delivery proof',
  summary: 'What was recorded at a delivery, such as who received it and when.',
  whenToUse: [
    'Use for delivery proof: the record of one delivery.',
    'It shows text only. The host stores and opens signatures and photos.',
  ],
  heading: 'Delivery 7730',
  scope: 'Two pallets',
  status: 'Delivered',
  detail: 'Left at goods-in.',
  records: [
    {
      id: 'received-by',
      title: 'Received by',
      note: 'Goods-in desk',
      fields: [
        { label: 'Date', value: 'March 15, 2026' },
      ],
    },
    {
      id: 'condition',
      title: 'Condition',
      note: 'One box dented.',
      fields: [
        { label: 'Status', value: 'Reported' },
      ],
    },
  ],
});
