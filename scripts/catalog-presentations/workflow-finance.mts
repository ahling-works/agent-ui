import { lastReceived } from './workflow-last-received.mts';

export default {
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
  InvoiceReview: [
    {
      name: 'all-matched',
      label: 'All matched',
      description: 'Show an invoice whose checks the host reports as matched.',
      props: {
        status: 'Ready to approve',
        value: 2,
        target: 2,
        items: [
          { label: 'Purchase order', status: 'Matched' },
          { label: 'Quantity', status: 'Matched' },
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
  BudgetVariance: [
    {
      name: 'spend-to-date',
      label: 'Spend to date',
      description: 'Show spending so far against the whole budget.',
      props: {
        status: 'On track',
        value: 27500,
        target: 60000,
        items: [
          { label: 'Events', budget: '40,000', actual: '19,000' },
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
  PortfolioOverview: [
    {
      name: 'closed-out',
      label: 'Closed out',
      description: 'Show what finished initiatives achieved.',
      props: {
        subtitle: 'Closed in 2025',
        status: 'Closed',
        items: [
          { label: 'Paperless invoices', outcome: 'Four days faster to pay', owner: 'Finance' },
        ],
      },
    },
    lastReceived,
  ],
};
