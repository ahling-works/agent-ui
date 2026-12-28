/** Every workflow component keeps its content when the connection drops. */
const lastReceived = {
  name: 'last-received',
  label: 'Last received',
  description: 'Keep the last content readable, marked as possibly out of date, while the host is offline.',
  props: { state: 'offline' },
};

export default {
  AppointmentBoard: [
    {
      name: 'without-status',
      label: 'Without a status',
      description: 'Keep an appointment visible when the host has not given it a status.',
      props: {
        items: [
          { label: '14:00 Home visit', owner: 'District nursing' },
          { label: '15:00 Phone call', status: 'Booked' },
        ],
      },
    },
    lastReceived,
  ],
  ClinicalTimeline: [
    {
      name: 'undated-event',
      label: 'Undated event',
      description: 'Keep an event visible when its date was never recorded.',
      props: {
        items: [
          { label: 'Tetanus vaccination', detail: 'Reported by the patient.' },
          { label: 'Clinic visit', date: '2026-02-11' },
        ],
      },
    },
    lastReceived,
  ],
  LedgerTable: [
    {
      name: 'missing-account',
      label: 'Missing account',
      description: 'Say that a value was not given instead of leaving an empty cell.',
      props: {
        title: 'Suspense entries',
        items: [
          { label: 'BNK-77', amount: 48.5, status: 'Unmatched' },
          { label: 'BNK-78', account: '1000 Cash', amount: 12, status: 'Matched' },
        ],
      },
    },
    lastReceived,
  ],
  CashflowChart: [
    {
      name: 'with-runway',
      label: 'With runway',
      description: 'List the runway beside each period without plotting it on the money scale.',
      props: {
        subtitle: 'Forecast',
        status: 'Forecast',
        items: [
          { label: 'April', inflow: 80, outflow: 100, runway: '7 months' },
          { label: 'May', inflow: 85, outflow: 100, runway: '6 months' },
        ],
      },
    },
    lastReceived,
  ],
  RiskBadge: [
    {
      name: 'not-rated',
      label: 'Not rated yet',
      description: 'Say plainly that no level was given.',
      props: {
        status: '',
        detail: 'The assessment has not been done.',
        items: [],
      },
    },
    lastReceived,
  ],
  ApprovalMatrix: [
    {
      name: 'waiting-on-one',
      label: 'Waiting on one approver',
      description: 'Show a missing answer as not given.',
      props: {
        status: '1 open',
        items: [
          { label: 'Audit fee', department_head: 'Approved' },
          { label: 'Server order', department_head: 'Approved', finance: 'Approved' },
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
  ProductionBoard: [
    {
      name: 'blocked-line',
      label: 'Blocked line',
      description: 'Show what stops a line in its own column.',
      props: {
        status: 'Stopped',
        items: [
          { label: 'Batch 902', status: 'Blocked', detail: 'Sensor fault on the filler.', owner: 'Maintenance' },
        ],
      },
    },
    lastReceived,
  ],
  InventoryHeatmap: [
    {
      name: 'not-counted',
      label: 'Not counted',
      description: 'Keep a missing count apart from a count of 0.',
      props: {
        status: 'Count in progress',
        items: [
          { label: 'Bolts M8', location: 'Dock A', value: 120 },
          { label: 'Bolts M8', location: 'Dock B', status: 'Recount' },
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
};
