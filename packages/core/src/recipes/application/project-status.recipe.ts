import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'project-status',
  title: 'Project status',
  summary: 'Risks, milestones and next steps of a project with owner, date and status.',
  whenToUse: [
    'Use for project status: where one project stands.',
    'The host decides the status of the project and of each entry.',
  ],
  heading: 'Store opening',
  scope: 'Week 11',
  status: 'At risk',
  detail: 'The floor delivery is one week late.',
  records: [
    {
      id: 'floor-delivery',
      title: 'Floor delivery',
      fields: [
        { label: 'Owner', value: 'Site manager' },
        { label: 'Date', value: 'March 24, 2026' },
        { label: 'Status', value: 'Late' },
      ],
    },
    {
      id: 'hire-opening-team',
      title: 'Hire opening team',
      fields: [
        { label: 'Owner', value: 'People team' },
        { label: 'Status', value: 'On track' },
      ],
    },
  ],
});
