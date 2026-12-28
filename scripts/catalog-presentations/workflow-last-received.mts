/** Every workflow component keeps its content when the connection drops. */
export const lastReceived = {
  name: 'last-received',
  label: 'Last received',
  description: 'Keep the last content readable, marked as possibly out of date, while the host is offline.',
  props: { state: 'offline' },
};
