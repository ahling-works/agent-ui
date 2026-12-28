import { lastReceived } from './workflow-last-received.mts';

export default {
  MatterOverview: [
    {
      name: 'closed-matter',
      label: 'Closed matter',
      description: 'Show how a finished matter ended.',
      props: {
        status: 'Closed',
        owner: 'Litigation team',
        date: '2026-05-30',
        detail: 'Settled before trial.',
        items: [
          { label: 'Settlement signed', date: '2026-05-28' },
        ],
      },
    },
    lastReceived,
  ],
  ClauseReview: [
    {
      name: 'clauses-agreed',
      label: 'Clauses agreed',
      description: 'Show how many clauses the host counts as agreed.',
      props: {
        value: 11,
        target: 12,
        items: [
          { label: '7.2 Liability', status: 'Change requested' },
        ],
      },
    },
    lastReceived,
  ],
  CaseTimeline: [
    {
      name: 'hearing-not-set',
      label: 'Hearing not set',
      description: 'Keep a coming event visible before the court sets its date.',
      props: {
        items: [
          { label: 'Answer filed', date: '2026-02-10' },
          { label: 'Trial', detail: 'The court has not set a date.' },
        ],
      },
    },
    lastReceived,
  ],
  EvidenceList: [
    {
      name: 'reviewed-count',
      label: 'Review progress',
      description: 'Show how much of the evidence the host reports as reviewed.',
      props: {
        value: 18,
        target: 25,
        items: [
          { label: 'Email thread', source: 'Mail export', status: 'Reviewed' },
        ],
      },
    },
    lastReceived,
  ],
  PrivilegeBanner: [
    {
      name: 'default-marking',
      label: 'Default marking',
      description: 'Show the standard marking when the host sends no wording of its own.',
      props: {
        status: '',
        title: '',
        subtitle: '',
        items: [],
        detail: 'Prepared for legal advice.',
      },
    },
    lastReceived,
  ],
};
