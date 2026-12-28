import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'knowledge-search',
  title: 'Knowledge search',
  summary: 'Knowledge results with a short extract and their source.',
  whenToUse: [
    'Use for a knowledge search: the results the host already found.',
    'It has no search box or filters. Pair it with TextInput or FilterBar.',
  ],
  heading: 'Travel policy',
  scope: 'Results from the staff handbook',
  status: '2 results',
  detail: 'Searched the handbook and the intranet.',
  records: [
    {
      id: 'booking-a-train',
      title: 'Booking a train',
      note: 'Book standard class up to three hours.',
      fields: [
        { label: 'Source', value: 'Staff handbook' },
      ],
    },
    {
      id: 'meals-while-travelling',
      title: 'Meals while travelling',
      note: 'Rates by country.',
      fields: [
        { label: 'Source', value: 'Finance intranet' },
      ],
    },
  ],
});
