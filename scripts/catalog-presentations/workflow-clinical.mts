import { lastReceived } from './workflow-last-received.mts';

export default {
  PatientSummary: [
    {
      name: 'clinic-visit',
      label: 'Clinic visit',
      description: 'Give the background to a planned visit, with the responsible team and date.',
      props: {
        title: 'Clinic visit',
        subtitle: 'Outpatients',
        status: 'Checked in',
        owner: 'Cardiology',
        date: '2026-03-12',
        detail: 'Routine review six weeks after discharge.',
        items: [
          { label: 'Reason for visit', detail: 'Follow-up' },
          { label: 'Interpreter', detail: 'Not needed' },
        ],
      },
    },
    lastReceived,
  ],
  CarePlan: [
    {
      name: 'goals-met',
      label: 'Goals met',
      description: 'Show progress as the number of goals the host counts as met.',
      props: {
        value: 3,
        target: 4,
        items: [
          { label: 'Eat three meals a day', status: 'Met' },
          { label: 'Sleep through the night', status: 'Not met' },
        ],
      },
    },
    lastReceived,
  ],
  MedicationList: [
    {
      name: 'at-discharge',
      label: 'At discharge',
      description: 'Show the list a pharmacy team reconciled before the patient went home.',
      props: {
        subtitle: 'At discharge',
        status: 'Reconciled',
        owner: 'Pharmacy',
        date: '2026-03-14',
        items: [
          { name: 'Metformin', dose: '500 mg', schedule: 'Twice a day with food', status: 'Continue' },
        ],
      },
    },
    lastReceived,
  ],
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
  VitalsPanel: [
    {
      name: 'host-assessed',
      label: 'Assessed by the host',
      description: 'Show the assessment only when the host sends one with the reading.',
      props: {
        subtitle: 'Bed 7',
        items: [
          { label: 'Oxygen saturation', reading: '91%', status: 'Reported to the ward doctor', owner: 'Ward nurse' },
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
};
