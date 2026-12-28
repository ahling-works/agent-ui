import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './record-list.js';
import {
  MAX_RECORD_FIELDS,
  MAX_RENDERED_RECORDS,
  RECORD_LIST_TEXT_LIMITS,
  RecordListEntry,
  type RecordListItem,
  type RecordList,
} from './record-list.js';

const RECORDS: RecordListItem[] = [
  { id: 'agreement', title: 'Northwind service agreement', meta: 'Modified Tuesday', note: 'Renewal terms attached.', kind: 'Document', tone: 'warning' },
  { id: 'standup', title: 'Weekly delivery standup', meta: '9:00 AM – 9:30 AM', kind: 'Event' },
  { id: 'intro', title: 'Intro call with Priya Raman', kind: 'Event', tone: 'info' },
];

async function mount(props: Partial<RecordList> = {}): Promise<RecordList> {
  const el = document.createElement('aui-record-list') as RecordList;
  Object.assign(el, { label: 'Search results', records: RECORDS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('RecordList element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders host records as a semantic list of activating rows', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('ul.records[role="list"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelectorAll('li.record')).toHaveLength(3);
    expect(el.shadowRoot?.textContent).toContain('Northwind service agreement');
    expect(el.shadowRoot?.textContent).toContain('Renewal terms attached.');
  });

  it('shows kind visibly, never by colour alone', async () => {
    const el = await mount();
    const kinds = [...(el.shadowRoot?.querySelectorAll('.kind') ?? [])].map((node) => node.textContent);
    expect(kinds).toEqual(['Document', 'Event', 'Event']);
  });

  it('shows named fields inside the row, in the host order and exact spelling', async () => {
    const fields = [{ label: 'Dose', value: '2.50 mg' }, { label: 'Route', value: 'By mouth' }, { label: 'Schedule', value: 'Evening' }];
    const el = await mount({ records: [{ id: 'w', title: 'Warfarin', fields }, { id: 'a', title: 'Aspirin' }] });
    const [first, second] = [...el.shadowRoot!.querySelectorAll('button.select')];
    expect([...first!.querySelectorAll('.field')].map((field) => field.textContent)).toEqual([
      'Dose: 2.50 mg', 'Route: By mouth', 'Schedule: Evening',
    ]);
    expect(second!.querySelector('[part="fields"]')).toBeNull();
    expect(RecordListEntry.props.parse({ label: 'Medications', state: 'ready', records: el.records }).records[0]!.fields).toEqual(fields);
  });

  it.each([
    [[{ label: 'Dose' }]], [[{ label: ' ', value: '5 mg' }]], [[{ label: 'Dose', value: 5 }]], [[null]], ['Dose'],
    [Array.from({ length: MAX_RECORD_FIELDS + 1 }, (_, index) => ({ label: `Field ${index}`, value: 'x' }))],
  ])('says it could not show the list rather than leave out a field it cannot read: %j', async (fields) => {
    const records = [{ id: 'w', title: 'Warfarin', fields }] as unknown as RecordListItem[];
    expect((await mount({ records })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(RecordListEntry.props.safeParse({ label: 'Medications', state: 'ready', records }).success).toBe(false);
  });

  it('always reports activation, whether or not the list is selectable', async () => {
    const el = await mount({ selectable: false });
    const events: unknown[] = [];
    el.addEventListener('aui-record-list-activated', (event) => events.push((event as CustomEvent).detail));
    el.addEventListener('aui-record-list-selection-changed', (event) => events.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select')[1]?.click();
    expect(events).toEqual([{ id: 'standup', title: 'Weekly delivery standup' }]);
  });

  it('selects on activation only when selectable, and reports the move exactly once', async () => {
    const el = await mount({ selectable: true });
    const activated: unknown[] = [];
    const selected: unknown[] = [];
    el.addEventListener('aui-record-list-activated', (event) => activated.push((event as CustomEvent).detail));
    el.addEventListener('aui-record-list-selection-changed', (event) => selected.push((event as CustomEvent).detail));

    const buttons = () => [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select') ?? [])];
    buttons()[0]?.click();
    await el.updateComplete;
    expect(buttons()[0]?.getAttribute('aria-current')).toBe('true');
    expect(selected).toEqual([{ id: 'agreement' }]);

    // Re-activating the already-selected record opens it again but does not
    // report a selection move — nothing actually changed.
    buttons()[0]?.click();
    await el.updateComplete;
    expect(activated).toHaveLength(2);
    expect(selected).toEqual([{ id: 'agreement' }]);
  });

  it('renders designed states and rejects malformed, duplicate, or non-array records', async () => {
    expect((await mount({ records: [] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const duplicate = await mount({ records: [RECORDS[0]!, RECORDS[0]!] });
    expect(duplicate.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const malformed = await mount({ records: [null] as unknown as RecordListItem[] });
    expect(malformed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const wrongCollection = await mount({ records: null as unknown as RecordListItem[] });
    expect(wrongCollection.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('lets the host override only the empty state detail with emptyNote', async () => {
    const generic = await mount({ records: [] });
    expect(generic.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('There is nothing here yet.');
    expect(generic.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Nothing to show');

    const specific = await mount({ records: [], emptyNote: 'No results for “budget report”.' });
    expect(specific.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('No results for “budget report”.');
    expect(specific.shadowRoot?.querySelector('.state-title')?.textContent).toBe('Nothing to show');
    // U-018 (#96): the empty block is plain content — the polite channel is
    // what announces the transition into it.
    expect(specific.shadowRoot?.querySelector('.state')?.hasAttribute('role')).toBe(false);

    // emptyNote is ignored outside the empty state.
    const loading = await mount({ records: [], emptyNote: 'No results.', state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state-detail')).toBeNull();
  });

  it('draws three record rows while loading, and no words inside them', async () => {
    const el = await mount({ records: [], state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line').length).toBe(3);
    // The silhouette sits inside aria-hidden: a word in it is a word no reader
    // will ever hear.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the records that have arrived while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelectorAll('li.record')).toHaveLength(RECORDS.length);
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the list under the notice while arriving, so the box is the list\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('keeps the last results received when offline and marks them stale', async () => {
    // A blank list would say "no results", which is a different answer from
    // "these results may be out of date".
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelectorAll('li.record')).toHaveLength(RECORDS.length);
    expect(el.shadowRoot?.textContent).toContain('Northwind service agreement');
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('bounds rendered record copy and activation titles without changing stable identity', async () => {
    const record: RecordListItem = {
      id: 'stable-record-id',
      title: 't'.repeat(RECORD_LIST_TEXT_LIMITS.title + 1),
      kind: 'k'.repeat(RECORD_LIST_TEXT_LIMITS.kind + 1),
      note: 'n'.repeat(RECORD_LIST_TEXT_LIMITS.note + 1),
      meta: 'm'.repeat(RECORD_LIST_TEXT_LIMITS.meta + 1),
    };
    const el = await mount({ records: [record], selectable: true });
    const activated: unknown[] = [];
    const selected: unknown[] = [];
    el.addEventListener('aui-record-list-activated', (event) => activated.push((event as CustomEvent).detail));
    el.addEventListener('aui-record-list-selection-changed', (event) => selected.push((event as CustomEvent).detail));

    const visibleTitle = el.shadowRoot?.querySelector('.title')?.textContent ?? '';
    expect(visibleTitle).toHaveLength(RECORD_LIST_TEXT_LIMITS.title);
    expect(visibleTitle.endsWith('…')).toBe(true);
    expect(el.shadowRoot?.querySelector('.kind')?.textContent).toHaveLength(RECORD_LIST_TEXT_LIMITS.kind);
    expect(el.shadowRoot?.querySelector('.note')?.textContent).toHaveLength(RECORD_LIST_TEXT_LIMITS.note);
    expect(el.shadowRoot?.querySelector('.meta')?.textContent).toHaveLength(RECORD_LIST_TEXT_LIMITS.meta);

    el.shadowRoot?.querySelector<HTMLButtonElement>('.select')?.click();
    await el.updateComplete;
    expect(activated).toEqual([{ id: record.id, title: visibleTitle }]);
    expect(selected).toEqual([{ id: record.id }]);
    expect(el.shadowRoot?.querySelector('.select')?.getAttribute('aria-current')).toBe('true');
    expect(el.records[0]).toBe(record);
  });

  it('bounds host-specific empty copy and rejects overlong stable identities', async () => {
    const empty = await mount({
      records: [],
      emptyNote: 'e'.repeat(RECORD_LIST_TEXT_LIMITS.emptyNote + 1),
    });
    const renderedNote = empty.shadowRoot?.querySelector('.state-detail')?.textContent ?? '';
    expect(renderedNote).toHaveLength(RECORD_LIST_TEXT_LIMITS.emptyNote);
    expect(renderedNote.endsWith('…')).toBe(true);

    const invalid = await mount({
      records: [{ id: 'i'.repeat(RECORD_LIST_TEXT_LIMITS.id + 1), title: 'Record' }],
    });
    expect(invalid.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(invalid.shadowRoot?.querySelector('.record')).toBeNull();
  });

  it('bounds large result sets and names the omitted host context', async () => {
    const records: readonly RecordListItem[] = Object.freeze(
      Array.from({ length: 1_005 }, (_, index): RecordListItem => Object.freeze({
        id: `record-${index}`,
        title: `Record ${index}`,
      })),
    );
    const el = await mount({ records });
    const rendered = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('li.record') ?? [])];

    expect(rendered).toHaveLength(MAX_RENDERED_RECORDS);
    expect(rendered[0]?.querySelector('.title')?.textContent).toBe('Record 0');
    expect(rendered.at(-1)?.querySelector('.title')?.textContent).toBe('Record 99');
    expect(rendered[0]?.getAttribute('aria-posinset')).toBe('1');
    expect(rendered.at(-1)?.getAttribute('aria-posinset')).toBe('100');
    expect(rendered[0]?.getAttribute('aria-setsize')).toBe('1005');
    expect(el.records).toBe(records);
    expect(el.shadowRoot?.querySelector('.omission-before')).toHaveProperty('hidden', true);
    expect(el.shadowRoot?.querySelector('.omission-after')?.textContent?.trim()).toBe(
      '905 records after this view are not shown.',
    );
    expect(el.shadowRoot?.querySelector('ul.records')?.getAttribute('aria-describedby')).toBe(
      'record-list-omission-after',
    );
  });

  it('keys activating controls by stable record identity across reorder', async () => {
    const el = await mount();
    const before = new Map(
      [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select') ?? [])].map((button) => [
        button.querySelector('.title')?.textContent,
        button,
      ]),
    );
    const focused = before.get('Weekly delivery standup');
    focused?.focus();

    el.records = [RECORDS[2]!, RECORDS[0]!, RECORDS[1]!];
    await el.updateComplete;
    const after = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select') ?? [])];

    expect(after.map((button) => button.querySelector('.title')?.textContent)).toEqual([
      'Intro call with Priya Raman',
      'Northwind service agreement',
      'Weekly delivery standup',
    ]);
    expect(after[2]).toBe(focused);
    expect(el.shadowRoot?.activeElement).toBe(focused);
  });

  it('keeps the selected record in the bounded window and forgets removed selection', async () => {
    const el = await mount({ selectable: true });
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select')[1]?.click();
    await el.updateComplete;

    const records = Array.from({ length: 1_005 }, (_, index): RecordListItem => ({
      id: `record-${index}`,
      title: `Record ${index}`,
    }));
    records[750] = RECORDS[1]!;
    el.records = records;
    await el.updateComplete;

    const rendered = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.select') ?? [])];
    expect(rendered[50]?.querySelector('.title')?.textContent).toBe('Weekly delivery standup');
    expect(rendered[50]?.getAttribute('aria-current')).toBe('true');
    expect(rendered[50]?.closest('li')?.getAttribute('aria-posinset')).toBe('751');
    expect(el.shadowRoot?.querySelector('.omission-before')?.textContent?.trim()).toBe(
      '700 records before this view are not shown.',
    );

    el.records = records.filter((record) => record.id !== 'standup');
    await el.updateComplete;
    el.records = records;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.select[aria-current="true"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toBe('Record 0');
  });
});

describe('RecordList catalog entry', () => {
  it('declares every surface state and describes every prop', () => {
    for (const state of REQUIRED_STATES) expect(RecordListEntry.states[state]).toBeDefined();
    for (const schema of Object.values(RecordListEntry.props.shape)) expect(schema.description).toBeTruthy();
  });

  it('exposes rendered parts and a complete preview without projection', () => {
    expect(RecordListEntry.acceptsChildren).toBe(false);
    expect(RecordListEntry.parts).toContain('record');
    expect(RecordListEntry.parts).toContain('omission');
    expect(RecordListEntry.preview?.props.records).toHaveLength(3);
  });

  it('rejects blank catalog identities and labels', () => {
    const base = { label: 'Results', records: [{ id: 'a', title: 'A' }], state: 'ready' };
    expect(RecordListEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(RecordListEntry.props.safeParse({ ...base, records: [{ id: '', title: 'A' }] }).success).toBe(false);
    expect(RecordListEntry.props.safeParse({ ...base, records: [{ id: 'a', title: '' }] }).success).toBe(false);
  });

  it('bounds catalog record copy, empty copy, and event details', () => {
    const base = { label: 'Results', records: [{ id: 'a', title: 'A' }], state: 'ready' };
    const limits = RECORD_LIST_TEXT_LIMITS;
    const recordWith = (field: 'id' | 'title' | 'kind' | 'note' | 'meta', length: number) => ({
      ...base,
      records: [{ id: 'a', title: 'A', [field]: 'x'.repeat(length) }],
    });

    expect(RecordListEntry.props.safeParse(recordWith('id', limits.id + 1)).success).toBe(false);
    expect(RecordListEntry.props.safeParse(recordWith('title', limits.title + 1)).success).toBe(false);
    expect(RecordListEntry.props.safeParse(recordWith('kind', limits.kind + 1)).success).toBe(false);
    expect(RecordListEntry.props.safeParse(recordWith('note', limits.note + 1)).success).toBe(false);
    expect(RecordListEntry.props.safeParse(recordWith('meta', limits.meta + 1)).success).toBe(false);
    expect(RecordListEntry.props.safeParse({
      ...base,
      emptyNote: 'x'.repeat(limits.emptyNote + 1),
    }).success).toBe(false);
    expect(RecordListEntry.events.Activated!.detail.safeParse({
      id: 'a',
      title: 'x'.repeat(limits.title + 1),
    }).success).toBe(false);
    expect(RecordListEntry.events.SelectionChanged!.detail.safeParse({
      id: 'x'.repeat(limits.id + 1),
    }).success).toBe(false);
  });

  it('declares no personalization axis', () => {
    expect(RecordListEntry.personalization).toBeNull();
  });
});
