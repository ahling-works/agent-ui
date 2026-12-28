import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'clause-review',
  title: 'Clause review',
  summary: 'Contract clauses under review with comment, owner and status.',
  whenToUse: [
    'Use for a clause review: the clauses of a contract someone is checking.',
    'The host supplies the text and the assessment. To compare two versions, use DiffView.',
  ],
  heading: 'Supply agreement',
  scope: 'Draft 3',
  status: 'In review',
  detail: 'Comments from the last call are included.',
  records: [
    {
      id: '7-2-liability',
      title: '7.2 Liability',
      note: 'The cap excludes data loss.',
      fields: [
        { label: 'Owner', value: 'Legal' },
        { label: 'Status', value: 'Change requested' },
      ],
    },
    {
      id: '9-1-termination',
      title: '9.1 Termination',
      note: 'Thirty days of notice.',
      fields: [
        { label: 'Status', value: 'Agreed' },
      ],
    },
  ],
});
