import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'org-directory',
  title: 'Org directory',
  summary: 'People and teams with role, team and phone.',
  whenToUse: [
    'Use for an org directory: whom to contact in an organization.',
    'It has no search. The host filters the list.',
  ],
  heading: 'Facilities',
  scope: 'Head office',
  status: '2 contacts',
  detail: 'Call reception outside office hours.',
  records: [
    {
      id: 'reception',
      title: 'Reception',
      fields: [
        { label: 'Role', value: 'Visitors and post' },
        { label: 'Team', value: 'Front office' },
        { label: 'Phone', value: 'Extension 100' },
      ],
    },
    {
      id: 'building-services',
      title: 'Building services',
      fields: [
        { label: 'Role', value: 'Heating, power and repairs' },
        { label: 'Team', value: 'Maintenance' },
        { label: 'Phone', value: 'Extension 140' },
      ],
    },
  ],
});
