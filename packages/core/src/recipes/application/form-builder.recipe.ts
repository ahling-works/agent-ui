import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'form-builder',
  title: 'Form builder',
  summary: 'Outline of a planned form with the type of each field and whether it is required.',
  whenToUse: [
    'Use beside a form builder: which fields a form will have before anyone builds it.',
    'It builds nothing. For a form people fill in, use AgentForm.',
  ],
  heading: 'Visitor form',
  scope: 'Reception',
  status: 'Draft',
  detail: 'Three questions, one page.',
  records: [
    {
      id: 'full-name',
      title: 'Full name',
      fields: [
        { label: 'Type', value: 'Text' },
        { label: 'Required', value: 'Yes' },
      ],
    },
    {
      id: 'visit-date',
      title: 'Visit date',
      fields: [
        { label: 'Type', value: 'Date' },
        { label: 'Required', value: 'Yes' },
      ],
    },
    {
      id: 'car-registration',
      title: 'Car registration',
      fields: [
        { label: 'Type', value: 'Text' },
        { label: 'Required', value: 'No' },
      ],
    },
  ],
});
