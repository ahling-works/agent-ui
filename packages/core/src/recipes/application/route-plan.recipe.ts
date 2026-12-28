import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'route-plan',
  title: 'Route plan',
  summary: 'Stops of a route in order with delivery window and status.',
  whenToUse: [
    'Use for a route plan: the stops of one route in the order of travel.',
    'The host plans the route. It draws no map.',
  ],
  heading: 'Route 12',
  scope: 'Van 3',
  status: 'On the road',
  detail: 'Start at the main depot.',
  records: [
    {
      id: 'bakery-mill-street',
      title: 'Bakery, Mill Street',
      fields: [
        { label: 'Window', value: '08:00 to 09:00' },
        { label: 'Status', value: 'Delivered' },
      ],
    },
    {
      id: 'school-kitchen',
      title: 'School kitchen',
      fields: [
        { label: 'Window', value: '09:30 to 10:30' },
        { label: 'Status', value: 'Next' },
      ],
    },
  ],
});
