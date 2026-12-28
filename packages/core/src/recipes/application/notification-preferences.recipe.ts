import { defineRecordListRecipe } from '../record-list-recipe.js';

export const recipe = defineRecordListRecipe({
  name: 'notification-preferences',
  title: 'Notification preferences',
  summary: 'Notification settings with channel and urgency.',
  whenToUse: [
    'Use for notification preferences: which notifications a person gets, where and how soon.',
    'It changes nothing. For the controls, use Toggle or Select.',
  ],
  heading: 'Notifications',
  scope: 'Your account',
  status: 'Quiet hours on',
  detail: 'Quiet hours are from 18:00 to 08:00.',
  records: [
    {
      id: 'approvals',
      title: 'Approvals',
      fields: [
        { label: 'Channel', value: 'Phone and email' },
        { label: 'Urgency', value: 'Right away' },
      ],
    },
    {
      id: 'weekly-summary',
      title: 'Weekly summary',
      fields: [
        { label: 'Channel', value: 'Email' },
        { label: 'Urgency', value: 'Monday morning' },
      ],
    },
  ],
});
