import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'policy-acknowledgment',
  title: 'Policy acknowledgment',
  summary: 'Parts of a policy and whether someone acknowledged it.',
  whenToUse: [
    'Use for a policy acknowledgment: what a policy covers and whether someone accepted it.',
    'It collects no acknowledgment. The host adds that control.',
  ],
  heading: 'Information security policy',
  scope: 'Version 5',
  status: 'Not acknowledged',
  detail: 'Applies to everyone with a company laptop.',
  records: [
    {
      id: 'password-rules',
      title: 'Password rules',
      note: 'Changed in this version.',
    },
    {
      id: 'working-from-home',
      title: 'Working from home',
      note: 'No change.',
    },
  ],
});
