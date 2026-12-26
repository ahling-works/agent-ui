import { afterEach, describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import { createAgentRunStore } from './store.js';
import {
  TRANSCRIPT_TIME_UNKNOWN,
  activeTaskId,
  bindAgentRun,
  clearProjections,
  defineProjection,
  getProjection,
  hasProjection,
  toReasoningPanelProps,
  toTaskListItems,
  toToolCallCardProps,
  toTranscriptEntries,
  type ToolCallCardProps,
} from './projections.js';

const RUN_STARTED = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run', timestamp: 10 } as const;

/** One small, realistic run reduced by the real reducer, never hand-assembled. */
function reduceRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    RUN_STARTED,
    { type: 'STEP_STARTED', stepName: 'research', timestamp: 11 },
    { type: 'TEXT_MESSAGE_START', messageId: 'u1', role: 'user' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u1', delta: 'Find the release notes.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'u1' },
    { type: 'REASONING_START', messageId: 'r1' },
    { type: 'REASONING_MESSAGE_START', messageId: 'r1', role: 'reasoning' },
    { type: 'REASONING_MESSAGE_CONTENT', messageId: 'r1', delta: 'Checked the tag index.' },
    {
      type: 'REASONING_ENCRYPTED_VALUE',
      subtype: 'message',
      entityId: 'r1',
      encryptedValue: 'opaque-provider-value',
    },
    { type: 'REASONING_MESSAGE_END', messageId: 'r1' },
    { type: 'REASONING_END', messageId: 'r1' },
    { type: 'TOOL_CALL_START', toolCallId: 'tool-1', toolCallName: 'search_notes' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{"query"' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: ':"release"}' },
    { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
    {
      type: 'TOOL_CALL_RESULT',
      toolCallId: 'tool-1',
      messageId: 'tool-message-1',
      content: '{"hits":3}',
    },
    { type: 'STEP_FINISHED', stepName: 'research', timestamp: 12 },
    { type: 'STEP_STARTED', stepName: 'summarise', timestamp: 13 },
    { type: 'TEXT_MESSAGE_START', messageId: 'a1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: 'Three notes matched.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'a1' },
  ]);
}

afterEach(() => {
  clearProjections();
});

describe('tool-call projections', () => {
  it('projects a completed call with its parsed arguments and result', () => {
    const props = toToolCallCardProps(reduceRun(), 'tool-1');
    expect(props).toEqual({
      toolName: 'search_notes',
      phase: 'succeeded',
      summary: 'Called search_notes and got a result back.',
      input: { query: 'release' },
      output: '{"hits":3}',
      state: 'ready',
    });
  });

  const call = (...rest: readonly unknown[]) =>
    reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 't', toolCallName: 'search_notes', timestamp: 100 },
      { type: 'TOOL_CALL_END', toolCallId: 't', timestamp: 120 },
      ...rest,
    ] as Parameters<typeof reduceAgUiEvents>[1]);
  const result = (timestamp?: number) => ({
    type: 'TOOL_CALL_RESULT', toolCallId: 't', messageId: 'm', content: 'ok',
    ...(timestamp === undefined ? {} : { timestamp }),
  });

  it('times a call from its first event to its result, not to the end of its arguments', () => {
    const run = call(result(350));
    expect(run.toolCalls[0]).toMatchObject({ startedAt: 100, finishedAt: 350 });
    expect(toToolCallCardProps(run, 't').durationMs).toBe(250);
    expect(call().toolCalls[0]).not.toHaveProperty('finishedAt');
  });

  it('times a call that arrives only as chunks', () => {
    const run = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_CHUNK', toolCallId: 't', toolCallName: 'search_notes', delta: '{', timestamp: 100 },
      { type: 'TOOL_CALL_CHUNK', delta: '}', timestamp: 140 },
    ]);
    expect(run.toolCalls[0]?.startedAt).toBe(100);
  });

  it('gives no duration when either time is missing or the clocks disagree', () => {
    expect(toToolCallCardProps(call(), 't')).not.toHaveProperty('durationMs');
    expect(toToolCallCardProps(call(result()), 't')).not.toHaveProperty('durationMs');
    expect(toToolCallCardProps(call(result(50)), 't')).not.toHaveProperty('durationMs');
  });

  it('keeps the times it saw when a message snapshot rebuilds the calls', () => {
    const run = call(result(350), {
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        {
          id: 'a', role: 'assistant',
          toolCalls: [{ id: 't', type: 'function', function: { name: 'search_notes', arguments: '{}' } }],
        },
        { id: 'm', role: 'tool', toolCallId: 't', content: 'ok' },
      ],
    });
    expect(toToolCallCardProps(run, 't')).toMatchObject({ phase: 'succeeded', durationMs: 250 });
  });

  it('shows a call the person stopped as cancelled, and leaves a finished one alone', () => {
    const stop = { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'cancelled' } };
    expect(toToolCallCardProps(call(stop), 't')).toMatchObject({
      phase: 'cancelled', state: 'ready', summary: 'Stopped search_notes before it finished.',
    });
    expect(toToolCallCardProps(call(result(350), stop), 't').phase).toBe('succeeded');
  });

  it('degrades an unmapped tool to a generic summary with the raw args under input', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 'x', toolCallName: 'quantum_frobnicate' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'x', delta: '{"axis":"z"}' },
      { type: 'TOOL_CALL_END', toolCallId: 'x' },
    ]);
    const props = toToolCallCardProps(snapshot, 'x');
    expect(hasProjection('quantum_frobnicate')).toBe(false);
    expect(props.phase).toBe('running');
    expect(props.summary).toBe('Called quantum_frobnicate and is waiting for the result.');
    expect(props.summary).not.toContain('{');
    expect(props.input).toEqual({ axis: 'z' });
  });

  it('keeps unparseable arguments as their source text rather than dropping them', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 'x', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'x', delta: '{bad' },
      { type: 'TOOL_CALL_END', toolCallId: 'x' },
    ]);
    expect(toToolCallCardProps(snapshot, 'x').input).toBe('{bad');
  });

  it('reports arguments still being written as a queued call in the streaming state', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 'x', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'x', delta: '{"q":' },
    ]);
    expect(toToolCallCardProps(snapshot, 'x')).toMatchObject({
      phase: 'queued',
      state: 'streaming',
    });
  });

  it('shows a call the transport abandoned as offline rather than finished', () => {
    const store = createAgentRunStore();
    store.dispatchMany([
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 'x', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'x', delta: '{}' },
      { type: 'TOOL_CALL_END', toolCallId: 'x' },
    ]);
    const snapshot = store.failTransport('socket closed', 'AG_UI_TRANSPORT_ERROR');
    expect(snapshot.error?.source).toBe('transport');
    expect(toToolCallCardProps(snapshot, 'x').state).toBe('offline');
  });

  it('projects an unknown id to the card empty state instead of throwing', () => {
    expect(toToolCallCardProps(reduceRun(), 'missing')).toEqual({
      toolName: '',
      phase: 'queued',
      state: 'empty',
    });
  });

  it('surfaces a failed call as a failed phase with error text', () => {
    const base = reduceRun();
    // The reducer has no event that fails a call outright today; the view type
    // does, so the projection must already handle it.
    const snapshot: AgentRunViewModel = {
      ...base,
      toolCalls: base.toolCalls.map((call) => ({ ...call, status: 'error' as const })),
    };
    expect(toToolCallCardProps(snapshot, 'tool-1')).toMatchObject({
      phase: 'failed',
      errorText: '{"hits":3}',
      summary: 'Called search_notes, which did not complete.',
    });
    expect(toToolCallCardProps(snapshot, 'tool-1').output).toBeUndefined();
  });
});

describe('the projection registry', () => {
  it('lets a host map one tool name and dispose the mapping', () => {
    const dispose = defineProjection('search_notes', ({ toolCall, defaults }) => ({
      ...defaults,
      summary: `Searched the notes for ${String((toolCall.arguments as { query: string }).query)}.`,
    }));
    expect(hasProjection('search_notes')).toBe(true);
    expect(getProjection('search_notes')).toBeTypeOf('function');
    expect(toToolCallCardProps(reduceRun(), 'tool-1').summary).toBe(
      'Searched the notes for release.',
    );
    dispose();
    expect(hasProjection('search_notes')).toBe(false);
    expect(toToolCallCardProps(reduceRun(), 'tool-1').summary).toBe(
      'Called search_notes and got a result back.',
    );
  });

  it('bounds a mapper that returns an out-of-contract value', () => {
    defineProjection('search_notes', ({ defaults }) => ({
      ...defaults,
      phase: 'not-a-phase' as ToolCallCardProps['phase'],
      state: 'nowhere' as ToolCallCardProps['state'],
      summary: 'x'.repeat(5_000),
      durationMs: Number.NaN,
    }));
    const props = toToolCallCardProps(reduceRun(), 'tool-1');
    expect(props.phase).toBe('succeeded');
    expect(props.state).toBe('ready');
    expect(props.summary).toHaveLength(512);
    expect(props.durationMs).toBeUndefined();
  });

  it('falls back to the generic degradation when a mapper throws', () => {
    defineProjection('search_notes', () => {
      throw new Error('host mapper failed');
    });
    expect(toToolCallCardProps(reduceRun(), 'tool-1').summary).toBe(
      'Called search_notes and got a result back.',
    );
  });

  it('refuses an empty tool name', () => {
    expect(() => defineProjection('  ', ({ defaults }) => defaults)).toThrow(TypeError);
  });
});

describe('transcript projection', () => {
  it('projects only the turns a person is meant to read', () => {
    // `at` is TRANSCRIPT_TIME_UNKNOWN, never blank: the shipped component's
    // `isEntry` rejects a blank time and `stateKind` then fails the WHOLE
    // transcript, so a blank default costs the reader the conversation rather
    // than the timestamp. Proven by mounting the element in
    // `projections-render.test.ts`.
    expect(toTranscriptEntries(reduceRun())).toEqual([
      {
        id: 'u1',
        speaker: 'user',
        content: 'Find the release notes.',
        at: TRANSCRIPT_TIME_UNKNOWN,
        status: 'complete',
      },
      {
        id: 'a1',
        speaker: 'agent',
        content: 'Three notes matched.',
        at: TRANSCRIPT_TIME_UNKNOWN,
        status: 'complete',
      },
    ]);
  });

  it('never puts a tool payload into the conversation', () => {
    const snapshot = reduceRun();
    expect(snapshot.messages.some((message) => message.role === 'tool')).toBe(true);
    const contents = toTranscriptEntries(snapshot).map((entry) => entry.content);
    expect(contents.join('|')).not.toContain('hits');
  });

  it('never puts reasoning into the conversation', () => {
    const snapshot = reduceRun();
    expect(snapshot.reasoning).toHaveLength(1);
    const ids = toTranscriptEntries(snapshot).map((entry) => entry.id);
    expect(ids).not.toContain('r1');
  });

  it('takes person-visible times from the host, never from a clock', () => {
    const entries = toTranscriptEntries(reduceRun(), { at: (_message, index) => `t${index}` });
    expect(entries.map((entry) => entry.at)).toEqual(['t0', 't2']);
  });

  it('marks the in-flight turn as streaming', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_START', messageId: 'a1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: 'Still writing' },
    ]);
    expect(toTranscriptEntries(snapshot)[0]).toMatchObject({ status: 'streaming' });
  });

  it('honours the system and developer options', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      {
        type: 'MESSAGES_SNAPSHOT',
        messages: [
          { id: 's1', role: 'system', content: 'House rules.' },
          { id: 'd1', role: 'developer', content: 'Internal instruction.' },
          { id: 'u1', role: 'user', content: 'Hello.' },
        ],
      },
    ]);
    expect(toTranscriptEntries(snapshot).map((entry) => entry.id)).toEqual(['s1', 'u1']);
    expect(toTranscriptEntries(snapshot, { includeSystem: false }).map((e) => e.id)).toEqual(['u1']);
    expect(toTranscriptEntries(snapshot, { includeDeveloper: true }).map((e) => e.id)).toEqual([
      's1',
      'd1',
      'u1',
    ]);
  });
});

describe('reasoning projection', () => {
  it('projects the visible summary and never the opaque carryover', () => {
    const snapshot = reduceRun();
    const props = toReasoningPanelProps(snapshot);
    expect(props).toEqual({
      label: 'Reasoning',
      summary: 'Checked the tag index.',
      open: false,
      state: 'ready',
    });
    expect(JSON.stringify(props)).not.toContain('opaque-provider-value');
  });

  it('puts later summaries in detail and reports an empty run as empty', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'REASONING_MESSAGE_CHUNK', messageId: 'r1', delta: 'First.' },
      { type: 'REASONING_MESSAGE_CHUNK', messageId: 'r2', delta: 'Second.' },
    ]);
    expect(toReasoningPanelProps(snapshot)).toMatchObject({
      summary: 'First.',
      detail: 'Second.',
      state: 'streaming',
    });
    expect(toReasoningPanelProps(createAgentRunViewModel())).toEqual({
      label: 'Reasoning',
      summary: '',
      open: false,
      state: 'empty',
    });
  });
});

describe('task-list projection', () => {
  it('projects steps as tasks and names the active one', () => {
    const items = toTaskListItems(reduceRun());
    expect(items).toEqual([
      { id: 'research', title: 'research', status: 'completed', progress: 100 },
      { id: 'summarise', title: 'summarise', status: 'current' },
    ]);
    expect(activeTaskId(items)).toBe('summarise');
  });

  it('gives a repeated step name a distinct id', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'STEP_STARTED', stepName: 'retry' },
      { type: 'STEP_FINISHED', stepName: 'retry' },
      { type: 'STEP_STARTED', stepName: 'retry' },
    ]);
    expect(toTaskListItems(snapshot).map((item) => item.id)).toEqual(['retry', 'retry~2']);
  });
});

describe('bindAgentRun', () => {
  it('assigns projected props onto a plain object and stops on unsubscribe', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = {};
    const unsubscribe = bindAgentRun(store, element, (snapshot) => ({
      label: 'Conversation',
      entries: toTranscriptEntries(snapshot),
      state: snapshot.status === 'running' ? 'streaming' : 'ready',
    }));

    expect(element).toEqual({ label: 'Conversation', entries: [], state: 'ready' });

    store.dispatchMany([
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_START', messageId: 'u1', role: 'user' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u1', delta: 'Hello.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'u1' },
    ]);
    expect(element['state']).toBe('streaming');
    expect(element['entries']).toEqual([
      { id: 'u1', speaker: 'user', content: 'Hello.', at: TRANSCRIPT_TIME_UNKNOWN, status: 'complete' },
    ]);

    unsubscribe();
    store.dispatchMany([
      { type: 'TEXT_MESSAGE_START', messageId: 'u2', role: 'user' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u2', delta: 'Ignored.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'u2' },
    ]);
    expect((element['entries'] as readonly unknown[]).length).toBe(1);
  });

  it('skips an assignment whose projected value is deep-equal to the last', () => {
    const store = createAgentRunStore();
    const assignments: string[] = [];
    const element = {
      set label(value: string) {
        assignments.push(`label=${value}`);
      },
      set entries(value: readonly unknown[]) {
        assignments.push(`entries=${String(value.length)}`);
      },
    };
    bindAgentRun(store, element, (snapshot) => ({
      label: 'Conversation',
      entries: toTranscriptEntries(snapshot),
    }));
    expect(assignments).toEqual(['label=Conversation', 'entries=0']);

    // A snapshot change that the projection does not depend on must not assign.
    store.dispatch(RUN_STARTED);
    expect(assignments).toEqual(['label=Conversation', 'entries=0']);

    store.dispatchMany([
      { type: 'TEXT_MESSAGE_START', messageId: 'u1', role: 'user' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u1', delta: 'Hello.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'u1' },
    ]);
    expect(assignments).toEqual(['label=Conversation', 'entries=0', 'entries=1']);
  });

  it('clears a prop the projection stops producing, and leaves foreign keys alone', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = { untouched: 'host-owned' };
    bindAgentRun(store, element, (snapshot) => {
      // The conditional-spread idiom the docs teach: the key is absent, not
      // undefined, once the run leaves the idle state.
      const errorText = snapshot.status === 'idle' ? 'Waiting to start.' : undefined;
      return {
        label: 'Conversation',
        ...(errorText === undefined ? {} : { errorText }),
      };
    });
    expect(element).toEqual({
      untouched: 'host-owned',
      label: 'Conversation',
      errorText: 'Waiting to start.',
    });

    store.dispatch(RUN_STARTED);
    expect(element['errorText']).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(element, 'errorText')).toBe(true);
    expect(element['label']).toBe('Conversation');
    expect(element['untouched']).toBe('host-owned');

    // A key that stays absent is not assigned again on every later snapshot.
    let writes = 0;
    Object.defineProperty(element, 'errorText', {
      configurable: true,
      get: () => undefined,
      set: () => {
        writes += 1;
      },
    });
    store.dispatchMany([
      { type: 'TEXT_MESSAGE_START', messageId: 'u1', role: 'user' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u1', delta: 'Hello.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'u1' },
    ]);
    expect(writes).toBe(0);
  });

  it('can defer the first assignment and reports a projection failure', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = {};
    const errors: unknown[] = [];
    bindAgentRun(
      store,
      element,
      (snapshot) => {
        if (snapshot.status === 'idle') throw new Error('not ready');
        return { state: 'ready' };
      },
      { immediate: false, onError: (error) => errors.push(error) },
    );
    expect(element).toEqual({});
    expect(errors).toHaveLength(0);

    store.dispatch({ type: 'TEXT_MESSAGE_CHUNK', messageId: 'nope' });
    expect(errors).toHaveLength(1);

    store.dispatch(RUN_STARTED);
    expect(element).toEqual({ state: 'ready' });
  });
});
