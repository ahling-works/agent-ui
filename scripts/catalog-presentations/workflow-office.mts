import { lastReceived } from './workflow-last-received.mts';

export default {
  KnowledgeSearch: [
    {
      name: 'one-source',
      label: 'One source',
      description: 'Show a single result with the date it was updated.',
      props: {
        status: '1 result',
        items: [
          { label: 'Parental leave', source: 'Staff handbook', date: '2026-01-04' },
        ],
      },
    },
    lastReceived,
  ],
  DocumentReview: [
    {
      name: 'findings-fixed',
      label: 'Findings fixed',
      description: 'Show fixed findings against all findings.',
      props: {
        value: 7,
        target: 9,
        items: [
          { label: 'Unclear delivery date', status: 'Open' },
        ],
      },
    },
    lastReceived,
  ],
  MeetingAgenda: [
    {
      name: 'after-the-meeting',
      label: 'After the meeting',
      description: 'Show the decision beside each item.',
      props: {
        status: 'Finished',
        items: [
          { label: 'Supplier choice', decision: 'Stay with the current supplier' },
        ],
      },
    },
    lastReceived,
  ],
  ProjectStatus: [
    {
      name: 'milestones-reached',
      label: 'Milestones reached',
      description: 'Show reached milestones against the plan.',
      props: {
        status: 'On track',
        value: 5,
        target: 8,
        items: [
          { label: 'Signs approved', status: 'Done' },
        ],
      },
    },
    lastReceived,
  ],
  DecisionLogPanel: [
    {
      name: 'replaced-decision',
      label: 'Replaced decision',
      description: 'Keep an older decision readable after a newer one replaced it.',
      props: {
        items: [
          { label: 'Open on March 28', status: 'Replaced', date: '2026-02-01' },
        ],
      },
    },
    lastReceived,
  ],
  HandoffBrief: [
    {
      name: 'accepted',
      label: 'Accepted handoff',
      description: 'Show who took over and when.',
      props: {
        status: 'Accepted',
        owner: 'Evening team',
        date: '2026-03-12T17:05Z',
        items: [
          { label: 'Refund approved', status: 'Done' },
        ],
      },
    },
    lastReceived,
  ],
  AutomationRun: [
    {
      name: 'running-now',
      label: 'Running now',
      description: 'Show finished steps while the run continues.',
      props: {
        status: 'Running',
        value: 3,
        target: 5,
        items: [
          { label: 'Send the summary', status: 'Waiting' },
        ],
      },
    },
    lastReceived,
  ],
  IntegrationHealth: [
    {
      name: 'all-connected',
      label: 'All connected',
      description: 'Show a quiet panel when the host reports no problem.',
      props: {
        status: 'All connected',
        items: [
          { label: 'Accounting', status: 'Connected' },
          { label: 'Mail', status: 'Connected' },
        ],
      },
    },
    lastReceived,
  ],
  PolicyAcknowledgment: [
    {
      name: 'acknowledged',
      label: 'Acknowledged',
      description: 'Show the receipt the host recorded.',
      props: {
        status: 'Acknowledged',
        date: '2026-03-12',
        items: [
          { label: 'Receipt', detail: 'Recorded by the host.', date: '2026-03-12T09:14Z' },
        ],
      },
    },
    lastReceived,
  ],
  OrgDirectory: [
    {
      name: 'on-call',
      label: 'On call',
      description: 'Show who is reachable now.',
      props: {
        status: 'Weekend',
        items: [
          { label: 'Duty engineer', phone: 'Extension 199', status: 'On call' },
        ],
      },
    },
    lastReceived,
  ],
  WorkloadBoard: [
    {
      name: 'unassigned-work',
      label: 'Unassigned work',
      description: 'Keep work without an owner visible in its own column.',
      props: {
        items: [
          { label: 'Photo shoot', status: 'Not started' },
          { label: 'Newsletter', owner: 'Web team' },
        ],
      },
    },
    lastReceived,
  ],
  FormBuilder: [
    {
      name: 'published-form',
      label: 'Published form',
      description: 'Show the outline of a form already in use.',
      props: {
        status: 'Published',
        date: '2026-03-01',
        items: [
          { label: 'Full name', type: 'Text' },
        ],
      },
    },
    lastReceived,
  ],
  DataQualityReport: [
    {
      name: 'checks-passed',
      label: 'Checks passed',
      description: 'Show passed checks against all checks.',
      props: {
        status: '1 problem',
        value: 19,
        target: 20,
        items: [
          { label: 'Phone number format', severity: 'Low', rows: 3 },
        ],
      },
    },
    lastReceived,
  ],
  AccessReview: [
    {
      name: 'grants-reviewed',
      label: 'Grants reviewed',
      description: 'Show reviewed grants against all grants.',
      props: {
        value: 42,
        target: 50,
        items: [
          { label: 'Audit archive', access: 'Read', status: 'Keep' },
        ],
      },
    },
    lastReceived,
  ],
  NotificationPreferences: [
    {
      name: 'email-only',
      label: 'Email only',
      description: 'Show an account that uses one channel.',
      props: {
        status: 'Email only',
        items: [
          { label: 'All notifications', channel: 'Email' },
        ],
      },
    },
    lastReceived,
  ],
  ResearchBrief: [
    {
      name: 'reviewed-brief',
      label: 'Reviewed brief',
      description: 'Show who reviewed the brief and when.',
      props: {
        status: 'Reviewed',
        owner: 'Operations',
        date: '2026-03-11',
        items: [
          { label: 'Finding', detail: 'Charging at the depot covers every route.' },
        ],
      },
    },
    lastReceived,
  ],
};
