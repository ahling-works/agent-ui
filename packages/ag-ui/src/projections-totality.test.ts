import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import { createAgentRunStore } from './store.js';
import { AG_UI_EVENT_TYPES, type AgUiEventType } from './protocol.js';
import {
  PROJECTION_LIMITS,
  TRANSCRIPT_TIME_UNKNOWN,
  clearProjections,
  toReasoningPanelProps,
  toSurfaceState,
  toTaskListItems,
  toTimelineEntries,
  toToolCallCardProps,
  toTranscriptEntries,
  type AgentSurface,
  type ProjectedSurfaceState,
} from './projections.js';

/**
 * Totality: no snapshot the reducer can produce makes a projection throw or
 * hand a surface a value that surface refuses.
 *
 * The other two suites cover different questions — `projections.test.ts` the
 * behaviour of each mapper, `projections-catalog.test.ts` schema parity with
 * the built entries. Neither sweeps the event space, so a projection can stop
 * being total on one event family without anything going red.
 */

const SURFACES: readonly AgentSurface[] = ['transcript', 'toolCalls', 'reasoning', 'tasks', 'state'];
const REQUIRED_STATES: readonly ProjectedSurfaceState[] = [
  'loading',
  'streaming',
  'empty',
  'error',
  'offline',
];
const SURFACE_STATES: readonly ProjectedSurfaceState[] = [...REQUIRED_STATES, 'ready'];
const SPEAKERS = ['user', 'agent', 'system'];
const ENTRY_STATUSES = ['sending', 'streaming', 'complete', 'error'];
const TOOL_PHASES = ['queued', 'running', 'awaiting-approval', 'succeeded', 'failed', 'declined', 'retrying', 'cancelled'];
const TASK_STATUSES = ['pending', 'current', 'completed', 'blocked'];
const TIMELINE_TONES = ['neutral', 'info', 'success', 'warning', 'danger'];

/** Anything carrying this prefix must never reach a rendered prop. */
const SECRET = 'SECRET_CARRYOVER_';

/**
 * A seeded linear congruential generator, so a failing case is replayable from
 * its seed alone. `Math.random()` would make a red run unreproducible, which is
 * the failure mode a property test exists to avoid.
 */
function lcg(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

type Pick = <T>(items: readonly T[]) => T;

const MESSAGE_IDS = ['m1', 'm2', 'm3'];
const TOOL_IDS = ['t1', 't2'];
const STEP_NAMES = ['research', 'research', 'write', '   '];
const TEXT = ['hello', 'a longer answer about renewals', '', '   '];
const TOOL_NAMES = ['search', 'write_file', ''];

/**
 * One builder per AG-UI event type, keyed by the type and checked against
 * `AG_UI_EVENT_TYPES` below — a new event in a future SDK bump fails this file
 * loudly rather than quietly going unexercised, which is exactly how a
 * projection stops being total without anyone noticing.
 */
const EVENT_BUILDERS: Record<AgUiEventType, (pick: Pick, next: () => number) => object> = {
  SUBAGENT_STARTED: () => ({ type: "SUBAGENT_STARTED", subagentRunId: "child", name: "Research" }),
  SUBAGENT_FINISHED: () => ({ type: "SUBAGENT_FINISHED", subagentRunId: "child" }),
  SUBAGENT_ERROR: () => ({ type: "SUBAGENT_ERROR", subagentRunId: "child", message: "Unavailable" }),
  RUN_STARTED: () => ({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' }),
  RUN_FINISHED: (pick) => ({
    type: 'RUN_FINISHED',
    threadId: 'thread',
    runId: 'run',
    outcome: pick([true, false])
      ? {
          type: 'interrupt',
          interrupts: [{ id: 'i1', reason: 'approval', toolCallId: pick(TOOL_IDS) }],
        }
      : { type: 'success' },
  }),
  RUN_ERROR: () => ({
    type: 'RUN_ERROR',
    message: 'The model refused the request.',
    code: 'refused',
  }),
  STEP_STARTED: (pick) => ({ type: 'STEP_STARTED', stepName: pick(STEP_NAMES) }),
  STEP_FINISHED: (pick) => ({ type: 'STEP_FINISHED', stepName: pick(STEP_NAMES) }),
  TEXT_MESSAGE_START: (pick) => ({
    type: 'TEXT_MESSAGE_START',
    messageId: pick(MESSAGE_IDS),
    role: pick(['assistant', 'user', 'system', 'developer']),
    name: pick(['Planner', undefined]),
  }),
  TEXT_MESSAGE_CONTENT: (pick) => ({
    type: 'TEXT_MESSAGE_CONTENT',
    messageId: pick(MESSAGE_IDS),
    delta: pick(TEXT),
  }),
  TEXT_MESSAGE_END: (pick) => ({ type: 'TEXT_MESSAGE_END', messageId: pick(MESSAGE_IDS) }),
  TEXT_MESSAGE_CHUNK: (pick) => ({
    type: 'TEXT_MESSAGE_CHUNK',
    messageId: pick(MESSAGE_IDS),
    role: pick(['assistant', 'user']),
    delta: pick(TEXT),
  }),
  TOOL_CALL_START: (pick) => ({
    type: 'TOOL_CALL_START',
    toolCallId: pick(TOOL_IDS),
    toolCallName: pick(TOOL_NAMES),
    parentMessageId: pick([...MESSAGE_IDS, undefined]),
  }),
  TOOL_CALL_ARGS: (pick) => ({
    type: 'TOOL_CALL_ARGS',
    toolCallId: pick(TOOL_IDS),
    delta: pick(['{"q":', '"renewals"}', 'not json']),
  }),
  TOOL_CALL_END: (pick) => ({ type: 'TOOL_CALL_END', toolCallId: pick(TOOL_IDS) }),
  TOOL_CALL_CHUNK: (pick) => ({
    type: 'TOOL_CALL_CHUNK',
    toolCallId: pick(TOOL_IDS),
    toolCallName: pick(TOOL_NAMES),
    delta: pick(['{"q":1}', '']),
  }),
  TOOL_CALL_RESULT: (pick) => ({
    type: 'TOOL_CALL_RESULT',
    messageId: pick(MESSAGE_IDS),
    toolCallId: pick(TOOL_IDS),
    content: '{"rows":[{"id":1}]}',
    role: 'tool',
  }),
  THINKING_START: () => ({ type: 'THINKING_START', title: 'Weighing options' }),
  THINKING_END: () => ({ type: 'THINKING_END' }),
  THINKING_TEXT_MESSAGE_START: () => ({ type: 'THINKING_TEXT_MESSAGE_START' }),
  THINKING_TEXT_MESSAGE_CONTENT: (pick) => ({
    type: 'THINKING_TEXT_MESSAGE_CONTENT',
    delta: pick(TEXT),
  }),
  THINKING_TEXT_MESSAGE_END: () => ({ type: 'THINKING_TEXT_MESSAGE_END' }),
  REASONING_START: (pick) => ({ type: 'REASONING_START', messageId: pick(MESSAGE_IDS) }),
  REASONING_MESSAGE_START: (pick) => ({
    type: 'REASONING_MESSAGE_START',
    messageId: pick(MESSAGE_IDS),
    role: 'reasoning',
  }),
  REASONING_MESSAGE_CONTENT: (pick) => ({
    type: 'REASONING_MESSAGE_CONTENT',
    messageId: pick(MESSAGE_IDS),
    delta: pick(['because the renewal date passed', '']),
  }),
  REASONING_MESSAGE_END: (pick) => ({ type: 'REASONING_MESSAGE_END', messageId: pick(MESSAGE_IDS) }),
  REASONING_MESSAGE_CHUNK: (pick) => ({
    type: 'REASONING_MESSAGE_CHUNK',
    messageId: pick(MESSAGE_IDS),
    delta: pick(['partial rationale', '']),
  }),
  REASONING_END: (pick) => ({ type: 'REASONING_END', messageId: pick(MESSAGE_IDS) }),
  REASONING_ENCRYPTED_VALUE: (pick, next) => ({
    type: 'REASONING_ENCRYPTED_VALUE',
    subtype: pick(['tool-call', 'message']),
    entityId: pick([...TOOL_IDS, ...MESSAGE_IDS]),
    encryptedValue: `${SECRET}${Math.floor(next() * 1_000)}`,
  }),
  STATE_SNAPSHOT: () => ({ type: 'STATE_SNAPSHOT', snapshot: { plan: ['one', 'two'] } }),
  STATE_DELTA: () => ({ type: 'STATE_DELTA', delta: [{ op: 'add', path: '/note', value: 'x' }] }),
  MESSAGES_SNAPSHOT: (pick) => ({
    type: 'MESSAGES_SNAPSHOT',
    messages: [
      { id: pick(MESSAGE_IDS), role: 'user', content: 'restore me' },
      { id: 'tool-reply', role: 'tool', content: '{"rows":[]}', toolCallId: pick(TOOL_IDS) },
    ],
  }),
  ACTIVITY_SNAPSHOT: (pick) => ({
    type: 'ACTIVITY_SNAPSHOT',
    messageId: pick(MESSAGE_IDS),
    activityType: 'search',
    content: { query: 'renewals' },
    replace: true,
  }),
  ACTIVITY_DELTA: (pick) => ({
    type: 'ACTIVITY_DELTA',
    messageId: pick(MESSAGE_IDS),
    activityType: 'search',
    patch: [{ op: 'add', path: '/hits', value: 3 }],
  }),
  RAW: () => ({ type: 'RAW', event: { anything: true }, source: 'provider' }),
  CUSTOM: () => ({ type: 'CUSTOM', name: 'telemetry', value: { ok: true } }),
};

function randomEvents(seed: number, count: number): readonly object[] {
  const next = lcg(seed);
  const pick: Pick = (items) => items[Math.floor(next() * items.length)] as never;
  const events: object[] = [];
  for (let index = 0; index < count; index += 1) {
    events.push(EVENT_BUILDERS[pick(AG_UI_EVENT_TYPES)](pick, next));
  }
  return events;
}

function secretsOf(snapshot: AgentRunViewModel): readonly string[] {
  const values: string[] = [];
  for (const carryover of snapshot.encryptedCarryover) values.push(carryover.value);
  for (const message of snapshot.messages) {
    if (message.encryptedValue !== undefined) values.push(message.encryptedValue);
  }
  for (const toolCall of snapshot.toolCalls) {
    if (toolCall.encryptedValue !== undefined) values.push(toolCall.encryptedValue);
  }
  for (const entry of snapshot.reasoning) {
    if (entry.encryptedValue !== undefined) values.push(entry.encryptedValue);
  }
  return values;
}

/**
 * Mirrors the five prop schemas AND the components' own runtime validation,
 * which is the stricter of the two — `transcript.ts:104-116`,
 * `task-list.ts:105-122`, `reasoning-panel.ts:128-141`, `timeline.ts:86-95`.
 */
function assertRenderable(snapshot: AgentRunViewModel): void {
  const entries = toTranscriptEntries(snapshot);
  expect(entries.length).toBeLessThanOrEqual(PROJECTION_LIMITS.transcriptEntries);
  let streamingTurns = 0;
  for (const entry of entries) {
    expect(entry.id.trim()).not.toBe('');
    expect(SPEAKERS).toContain(entry.speaker);
    expect(entry.content.trim()).not.toBe('');
    expect(entry.content.length).toBeLessThanOrEqual(PROJECTION_LIMITS.transcriptContentCharacters);
    expect(entry.at.trim()).not.toBe('');
    expect(ENTRY_STATUSES).toContain(entry.status);
    if (entry.status === 'streaming') streamingTurns += 1;
  }
  expect(streamingTurns).toBeLessThanOrEqual(1);
  expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);

  for (const toolCall of snapshot.toolCalls) {
    const card = toToolCallCardProps(snapshot, toolCall.id);
    expect(typeof card.toolName).toBe('string');
    expect(TOOL_PHASES).toContain(card.phase);
    expect(SURFACE_STATES).toContain(card.state);
  }
  const unknownCard = toToolCallCardProps(snapshot, 'no-such-call');
  expect(SURFACE_STATES).toContain(unknownCard.state);

  const tasks = toTaskListItems(snapshot);
  for (const task of tasks) {
    expect(task.id.trim()).not.toBe('');
    expect(task.title.trim()).not.toBe('');
    expect(task.title.length).toBeLessThanOrEqual(PROJECTION_LIMITS.taskTitleCharacters);
    expect(TASK_STATUSES).toContain(task.status);
    if (task.progress !== undefined) {
      expect(task.progress).toBeGreaterThanOrEqual(0);
      expect(task.progress).toBeLessThanOrEqual(100);
    }
  }
  expect(new Set(tasks.map((task) => task.id)).size).toBe(tasks.length);

  const reasoning = toReasoningPanelProps(snapshot);
  expect(reasoning.label.trim()).not.toBe('');
  expect(reasoning.label.length).toBeLessThanOrEqual(PROJECTION_LIMITS.reasoningLabelCharacters);
  expect(reasoning.summary.length).toBeLessThanOrEqual(PROJECTION_LIMITS.reasoningSummaryCharacters);
  expect(typeof reasoning.open).toBe('boolean');
  expect(SURFACE_STATES).toContain(reasoning.state);
  // Detail with no summary is an error by the component's own rule (:139).
  expect(reasoning.detail === undefined || reasoning.summary.trim() !== '').toBe(true);

  // The Timeline fails the WHOLE component on a blank id, title or time, or
  // on any duplicate id (`timeline.ts:86-95,171-173`) — the same trap the
  // transcript carries, so it earns the same total guarantee.
  const timeline = toTimelineEntries(snapshot);
  expect(timeline.length).toBeLessThanOrEqual(PROJECTION_LIMITS.timelineEntries);
  for (const entry of timeline) {
    expect(entry.id.trim()).not.toBe('');
    expect(entry.title.trim()).not.toBe('');
    expect(entry.title.length).toBeLessThanOrEqual(PROJECTION_LIMITS.timelineTitleCharacters);
    expect(entry.at.trim()).not.toBe('');
    if (entry.tone !== undefined) expect(TIMELINE_TONES).toContain(entry.tone);
    if (entry.detail !== undefined) {
      expect(entry.detail.length).toBeLessThanOrEqual(
        PROJECTION_LIMITS.timelineDetailCharacters,
      );
    }
  }
  expect(new Set(timeline.map((entry) => entry.id)).size).toBe(timeline.length);

  for (const surface of SURFACES) expect(SURFACE_STATES).toContain(toSurfaceState(snapshot, surface));

  const rendered = JSON.stringify({
    entries,
    cards: snapshot.toolCalls.map((toolCall) => toToolCallCardProps(snapshot, toolCall.id)),
    tasks,
    reasoning,
    timeline,
  });
  for (const secret of secretsOf(snapshot)) expect(rendered).not.toContain(secret);
  expect(rendered).not.toContain(SECRET);
}

describe('the event generator itself', () => {
  it('builds every event type the boundary accepts', () => {
    expect(Object.keys(EVENT_BUILDERS).sort()).toEqual([...AG_UI_EVENT_TYPES].sort());
    expect(AG_UI_EVENT_TYPES.length).toBeGreaterThan(20);
  });

  it('replays identically from a seed', () => {
    expect(randomEvents(7, 40)).toEqual(randomEvents(7, 40));
    expect(randomEvents(7, 40)).not.toEqual(randomEvents(8, 40));
  });

  it('reaches the reducer rather than being rejected wholesale', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), randomEvents(3, 200));
    expect(snapshot.eventCount).toBeGreaterThan(0);
    expect(
      snapshot.messages.length + snapshot.toolCalls.length + snapshot.steps.length,
    ).toBeGreaterThan(0);
  });
});

describe('projections are total over every reachable snapshot', () => {
  it('holds on every prefix of 24 seeded event sequences', () => {
    for (let seed = 1; seed <= 24; seed += 1) {
      let snapshot = createAgentRunViewModel();
      assertRenderable(snapshot);
      for (const event of randomEvents(seed, 60)) {
        snapshot = reduceAgUiEvents(snapshot, [event]);
        assertRenderable(snapshot);
      }
    }
  });

  it('is deterministic: the same snapshot projects deep-equal twice', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), randomEvents(11, 120));
    expect(toTranscriptEntries(snapshot)).toEqual(toTranscriptEntries(snapshot));
    expect(toTaskListItems(snapshot)).toEqual(toTaskListItems(snapshot));
    expect(toReasoningPanelProps(snapshot)).toEqual(toReasoningPanelProps(snapshot));
  });

  it('survives a snapshot cast from untyped host code', () => {
    const hostile = {
      ...createAgentRunViewModel(),
      messages: [{ id: '', role: 'assistant', text: 'x', status: 'complete', toolCallIds: [] }],
      steps: [{ name: '', status: 'running' }],
    } as unknown as AgentRunViewModel;
    expect(toTranscriptEntries(hostile)).toEqual([]);
    expect(toSurfaceState(hostile, 'nonsense' as AgentSurface)).toBe('empty');
    expect(toTaskListItems(hostile)[0]?.title).toBe('Step 1');
  });
});

describe('all five designed states are reachable, on every surface', () => {
  const started = [{ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' }] as const;

  function observed(surface: AgentSurface): Set<ProjectedSurfaceState> {
    const seen = new Set<ProjectedSurfaceState>();
    const record = (snapshot: AgentRunViewModel) => seen.add(toSurfaceState(snapshot, surface));

    record(createAgentRunViewModel());
    record(reduceAgUiEvents(createAgentRunViewModel(), started));
    record(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'partial' },
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
        { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"q":1}' },
        { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
        { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'weighing' },
        { type: 'STEP_STARTED', stepName: 'research' },
        { type: 'STATE_SNAPSHOT', snapshot: { revision: 1 } },
      ]),
    );
    record(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
        { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'the answer' },
        { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
        { type: 'TOOL_CALL_END', toolCallId: 't1' },
        { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
        { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'the renewal lapsed' },
        { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
        { type: 'STEP_STARTED', stepName: 'research' },
        { type: 'STEP_FINISHED', stepName: 'research' },
        { type: 'STATE_SNAPSHOT', snapshot: { revision: 1 } },
        { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/revision', value: 2 }] },
        { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'success' } },
      ]),
    );
    record(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'RUN_ERROR', message: 'The model refused the request.' },
      ]),
    );

    const store = createAgentRunStore();
    store.dispatchMany(started);
    record(store.failTransport('The connection dropped mid-run.', 'AG_UI_TRANSPORT_ABORTED'));
    return seen;
  }

  it.each(SURFACES)('%s reaches loading, streaming, empty, error, offline and ready', (surface) => {
    const seen = [...observed(surface)];
    for (const state of REQUIRED_STATES) expect(seen).toContain(state);
    expect(seen).toContain('ready');
  });

  it('reaches every card state one step can be in', () => {
    const seen = new Set<ProjectedSurfaceState>();
    const collect = (snapshot: AgentRunViewModel) => {
      for (const toolCall of snapshot.toolCalls) {
        seen.add(toToolCallCardProps(snapshot, toolCall.id).state);
      }
    };
    collect(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
        { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"q":1}' },
      ]),
    );
    collect(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: '' },
      ]),
    );
    collect(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: '' },
        { type: 'TOOL_CALL_END', toolCallId: 't1' },
      ]),
    );
    collect(
      reduceAgUiEvents(createAgentRunViewModel(), [
        ...started,
        { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
        { type: 'TOOL_CALL_END', toolCallId: 't1' },
      ]),
    );
    const store = createAgentRunStore();
    store.dispatchMany([
      ...started,
      { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
    ]);
    collect(store.failTransport('The connection dropped mid-run.'));

    for (const state of ['loading', 'streaming', 'error', 'offline', 'ready']) {
      expect([...seen]).toContain(state);
    }
    // `empty` is deliberately absent from a card: "Nothing has been called on
    // this turn" is a statement about the surface, and a card has a call.
    expect([...seen]).not.toContain('empty');
    expect(toSurfaceState(createAgentRunViewModel(), 'toolCalls')).toBe('empty');
  });
});

describe('a run failure does not throw away the answer already on screen', () => {
  const delivered = reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Northwind renews in March.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'RUN_ERROR', message: 'The tool call quota was exhausted.' },
  ]);

  it('keeps the conversation and leaves the failure to the host', () => {
    // Only loading, streaming and offline retain their turns, and the
    // transcript's `error` copy names a broken message, not a failed agent.
    expect(delivered.error?.message).toBe('The tool call quota was exhausted.');
    expect(toSurfaceState(delivered, 'transcript')).toBe('ready');
    expect(toTranscriptEntries(delivered)).toHaveLength(1);
  });

  it('still says so on a surface that has nothing to show', () => {
    expect(toSurfaceState(delivered, 'tasks')).toBe('error');
  });

  it('shows a step left open by a failed run as not completed, not as broken input', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
      { type: 'RUN_ERROR', message: 'The model refused the request.' },
    ]);
    expect(toToolCallCardProps(snapshot, 't1')).toMatchObject({ phase: 'failed', state: 'ready' });
  });

  it('marks a call the run is interrupted on as awaiting approval', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'send_email' },
      {
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'i1', reason: 'approval', toolCallId: 't1' }],
        },
      },
    ]);
    expect(snapshot.interrupts).toHaveLength(1);
    expect(toToolCallCardProps(snapshot, 't1').phase).toBe('awaiting-approval');
  });

  it('keeps what arrived when the transport drops', () => {
    const store = createAgentRunStore();
    store.dispatchMany([
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'assistant', delta: 'partial' },
    ]);
    const dropped = store.failTransport('The connection dropped mid-run.');
    expect(toSurfaceState(dropped, 'transcript')).toBe('offline');
    expect(toTranscriptEntries(dropped)).toHaveLength(1);
  });
});

describe('what must never cross', () => {
  const withEverything = reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Northwind renews in March.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search', parentMessageId: 'm1' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"q":"renewals"}' },
    { type: 'TOOL_CALL_END', toolCallId: 't1' },
    { type: 'TOOL_CALL_RESULT', messageId: 'm2', toolCallId: 't1', content: '{"rows":[{"id":1}]}' },
    { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
    { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'the contract lapsed' },
    { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
    {
      type: 'REASONING_ENCRYPTED_VALUE',
      subtype: 'message',
      entityId: 'r1',
      encryptedValue: `${SECRET}opaque`,
    },
    { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'success' } },
  ]);

  it('keeps tool results and reasoning out of the conversation record', () => {
    const entries = toTranscriptEntries(withEverything);
    expect(entries.map((entry) => entry.id)).toEqual(['m1']);
    const rendered = JSON.stringify(entries);
    expect(rendered).not.toContain('rows');
    expect(rendered).not.toContain('the contract lapsed');
  });

  it('keeps opaque carryover out of every projection', () => {
    expect(withEverything.encryptedCarryover.length).toBeGreaterThan(0);
    expect(
      JSON.stringify({
        entries: toTranscriptEntries(withEverything),
        card: toToolCallCardProps(withEverything, 't1'),
        tasks: toTaskListItems(withEverything),
        reasoning: toReasoningPanelProps(withEverything),
      }),
    ).not.toContain(SECRET);
  });

  it('names a turn with no recorded time rather than blanking it', () => {
    expect(toTranscriptEntries(withEverything)[0]?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });
});

// The registry is module state; leaving a mapper behind would leak into the
// suites that run after this file.
clearProjections();
