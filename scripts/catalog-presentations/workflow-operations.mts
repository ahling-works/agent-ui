import { lastReceived } from './workflow-last-received.mts';

export default {
  JobsiteDailyLog: [
    {
      name: 'draft-log',
      label: 'Draft log',
      description: 'Show a log the site has not submitted yet.',
      props: {
        status: 'Draft',
        owner: 'Site manager',
        date: '2026-03-12',
        items: [
          { label: 'Concrete pour', status: 'Postponed' },
        ],
      },
    },
    lastReceived,
  ],
  SafetyChecklist: [
    {
      name: 'checks-done',
      label: 'Checks done',
      description: 'Show how many checks the host reports as done.',
      props: {
        value: 9,
        target: 12,
        items: [
          { label: 'Access ladder tied', status: 'Passed' },
        ],
      },
    },
    lastReceived,
  ],
  PunchList: [
    {
      name: 'nearly-done',
      label: 'Nearly done',
      description: 'Show fixed defects against the whole list.',
      props: {
        status: '1 open',
        value: 23,
        target: 24,
        items: [
          { label: 'Paint touch-up, stair B', status: 'Open' },
        ],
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
  WorkOrderCard: [
    {
      name: 'scheduled-order',
      label: 'Scheduled order',
      description: 'Show who has the order and when it is planned.',
      props: {
        status: 'Scheduled',
        owner: 'Maintenance',
        date: '2026-03-19',
        items: [
          { label: 'Collect parts', status: 'Not started' },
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
  ShipmentTracker: [
    {
      name: 'delivered',
      label: 'Delivered',
      description: 'Show a finished shipment.',
      props: {
        status: 'Delivered',
        date: '2026-03-15',
        items: [
          { label: 'Received at dock 4', date: '2026-03-15', status: 'Done' },
        ],
      },
    },
    lastReceived,
  ],
  RoutePlan: [
    {
      name: 'stops-done',
      label: 'Stops done',
      description: 'Show finished stops against the whole route.',
      props: {
        value: 6,
        target: 14,
        items: [
          { label: 'Hospital store', window: '11:00 to 12:00' },
        ],
      },
    },
    lastReceived,
  ],
  DeliveryProof: [
    {
      name: 'refused',
      label: 'Refused delivery',
      description: 'Show why a delivery was not accepted.',
      props: {
        status: 'Refused',
        items: [
          { label: 'Reason', detail: 'Wrong pallet size.' },
        ],
      },
    },
    lastReceived,
  ],
};
