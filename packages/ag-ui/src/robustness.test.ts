import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents } from './reducer.js';
import { consumeAgUiEvents, createAgentRunStore } from './store.js';
import { AG_UI_LIMITS, safeParseAgUiEvent } from './protocol.js';
import { safeApplyJsonPatch } from './json-patch.js';

const START = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

describe('AG-UI hostile-input and lifecycle invariants', () => {
  it('snapshots a changing getter once before reduction', () => {
    let reads = 0;
    const event = { type: 'STATE_SNAPSHOT' } as Record<string, unknown>;
    Object.defineProperty(event, 'snapshot', {
      enumerable: true,
      get() {
        reads += 1;
        if (reads > 1) throw new Error('second read');
        return { safe: true };
      },
    });
    const store = createAgentRunStore();
    store.dispatch(START);
    expect(() => store.dispatch(event)).not.toThrow();
    expect(store.getSnapshot().state).toEqual({ safe: true });
  });

  it('reads an item of a list once', () => {
    let reads = 0;
    const snapshot = Object.defineProperty([0], 0, {
      enumerable: true,
      get() {
        reads += 1;
        return reads;
      },
    });
    expect(safeParseAgUiEvent({ type: 'STATE_SNAPSHOT', snapshot })).toMatchObject({ success: true, event: { snapshot: [1] } });
  });

  it('refuses an oversized patch value for its size, before listing what is wrong in it', () => {
    const value = Array(AG_UI_LIMITS.maxJsonNodes).fill(undefined);
    expect(safeApplyJsonPatch({}, [{ op: 'add', path: '/x', value }])).toMatchObject({
      success: false,
      error: { name: 'JsonPatchError', message: 'JSON payload is too large.', operationIndex: -1 },
    });
  });

  it('counts a value used in several places in each of them', () => {
    const shared = Array(500).fill(undefined);
    expect(safeApplyJsonPatch({}, [{ op: 'add', path: '/x', value: Array(200).fill(shared) }])).toMatchObject({
      success: false,
      error: { message: 'JSON payload is too large.' },
    });
    const loop: Record<string, unknown> = {};
    loop['self'] = loop;
    expect(safeParseAgUiEvent({ type: 'CUSTOM', name: 'x', value: loop })).toMatchObject({
      success: false,
      issues: [{ message: 'Cyclic values are not valid JSON.' }],
    });
  });

  it('bounds what the copies of one patch add up to', () => {
    const rows = Array.from({ length: 30 }, () => Array(999).fill(0));
    const copies = (count: number) => Array.from({ length: count }, (_, index) => ({ op: 'copy' as const, from: '/rows', path: `/copy${index}` }));
    expect(safeApplyJsonPatch({ rows }, copies(3)).success).toBe(true);
    expect(safeApplyJsonPatch({ rows }, copies(4))).toMatchObject({
      success: false,
      error: { name: 'JsonPatchError', message: 'JSON payload is too large.', operationIndex: -1 },
    });
  });

  it('does not count a move, which adds nothing', () => {
    const rows = Array.from({ length: 30 }, () => Array(999).fill(0));
    const moves = Array.from({ length: 10 }, (_, index) => ({ op: 'move' as const, from: index % 2 ? '/b' : '/a', path: index % 2 ? '/a' : '/b' }));
    const result = safeApplyJsonPatch({ a: rows }, moves);
    expect(result).toEqual({ success: true, value: { a: rows } });
    expect(result.success && result.value.a).not.toBe(rows);
  });

  it('names a patch operation that throws while it is read as invalid', () => {
    const operation = Object.defineProperty({ path: '/x' }, 'op', { enumerable: true, get: () => { throw new Error('ran the getter'); } });
    const result = safeApplyJsonPatch({}, [operation] as never);
    const invalid = { success: false, error: { name: 'JsonPatchError', message: 'Invalid JSON Patch operation.', operationIndex: -1 } };
    expect(result).toMatchObject(invalid);
    const guarded = new Proxy({ op: 'add', path: '/x', value: 1 }, { getOwnPropertyDescriptor: () => { throw new TypeError('no descriptors'); } });
    expect(safeApplyJsonPatch({}, [guarded] as never)).toMatchObject(invalid);
  });

  it('rejects overlapping, foreign, and post-terminal run events without corruption', () => {
    const active = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'RUN_STARTED', threadId: 'other', runId: 'other' },
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'foreign' },
    ]);
    expect(active).toMatchObject({ status: 'running', threadId: 'thread', runId: 'run' });
    const terminal = reduceAgUiEvents(active, [
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'late', delta: 'ignored' },
    ]);
    expect(terminal.status).toBe('completed');
    expect(terminal.messages).toHaveLength(0);
  });

  it('merges same-thread run input and isolates a new thread', () => {
    const previous = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'old', role: 'user', content: 'history' }] },
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' },
      {
        type: 'RUN_STARTED',
        threadId: 'thread',
        runId: 'next',
        input: {
          threadId: 'thread',
          runId: 'next',
          messages: [{ id: 'new', role: 'user', content: 'delta' }],
          tools: [],
          context: [],
        },
      },
    ]);
    expect(previous.messages.map((message) => message.id)).toEqual(['old', 'new']);
    const isolated = reduceAgUiEvents(previous, [
      { type: 'RUN_ERROR', message: 'done' },
      { type: 'RUN_STARTED', threadId: 'other', runId: 'other' },
    ]);
    expect(isolated.messages).toHaveLength(0);
  });

  it('backfills tool-first parent links and rejects result message collisions', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'TOOL_CALL_START', toolCallId: 'tool', toolCallName: 'search', parentMessageId: 'parent' },
      { type: 'TOOL_CALL_END', toolCallId: 'tool' },
      { type: 'TEXT_MESSAGE_START', messageId: 'parent', role: 'assistant' },
      { type: 'TEXT_MESSAGE_END', messageId: 'parent' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tool', messageId: 'parent', content: 'must not replace' },
    ]);
    expect(model.messages).toEqual([
      expect.objectContaining({ id: 'parent', role: 'assistant', toolCallIds: ['tool'] }),
    ]);
    expect(model.toolCalls[0]).toMatchObject({ status: 'waiting' });
  });

  it('owns interrupt metadata and preserves terminal token usage', () => {
    const metadata = { approval: { risk: 'low' } };
    const store = createAgentRunStore();
    store.dispatch(START);
    store.dispatch({
      type: 'RUN_FINISHED',
      threadId: 'thread',
      runId: 'run',
      outcome: { type: 'interrupt', interrupts: [{ id: 'i', reason: 'approval', metadata }] },
      usage: [{ provider: 'openai', totalTokens: 12 }],
    });
    metadata.approval.risk = 'changed';
    expect(store.getSnapshot().interrupts[0]?.metadata).toEqual({ approval: { risk: 'low' } });
    expect(store.getSnapshot().usage).toEqual([expect.objectContaining({ totalTokens: 12 })]);
  });

  it('bounds malformed-frame diagnostics', () => {
    const store = createAgentRunStore();
    for (let index = 0; index < AG_UI_LIMITS.maxValidationIssues + 20; index += 1) store.dispatch({});
    expect(store.getSnapshot().validationIssues).toHaveLength(AG_UI_LIMITS.maxValidationIssues);
    store.dispatchJson('x'.repeat(AG_UI_LIMITS.maxJsonFrameCharacters + 1));
    expect(store.getSnapshot().rejectedEventCount).toBe(AG_UI_LIMITS.maxValidationIssues + 21);
  });

  it('bounds object-event strings and accumulated streamed entities', () => {
    const store = createAgentRunStore();
    store.dispatch(START);
    store.dispatch({
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        {
          id: 'oversized',
          role: 'assistant',
          content: 'x'.repeat(AG_UI_LIMITS.maxJsonStringCharacters + 1),
        },
      ],
    });
    expect(store.getSnapshot()).toMatchObject({ rejectedEventCount: 1, messages: [] });

    const events: unknown[] = [];
    for (let index = 0; index <= AG_UI_LIMITS.maxMessages; index += 1) {
      events.push(
        { type: 'TEXT_MESSAGE_START', messageId: `m${index}`, role: 'assistant' },
        { type: 'TEXT_MESSAGE_END', messageId: `m${index}` },
      );
    }
    store.dispatchMany(events);
    expect(store.getSnapshot().messages).toHaveLength(AG_UI_LIMITS.maxMessages);
    const issuesBefore = store.getSnapshot().validationIssues.length;
    store.dispatch({ type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' });
    store.dispatch({
      type: 'RUN_STARTED',
      threadId: 'thread',
      runId: 'next',
      input: {
        threadId: 'thread',
        runId: 'next',
        messages: [{ id: 'overflow', role: 'user', content: 'new' }],
        tools: [],
        context: [],
      },
    });
    expect(store.getSnapshot().validationIssues.length).toBe(issuesBefore + 1);
    expect(store.getSnapshot().messages).toHaveLength(AG_UI_LIMITS.maxMessages);
  });

  it('turns truncated and rejected transports into terminal host state', async () => {
    async function* truncated() {
      yield START;
    }
    const truncatedResult = await consumeAgUiEvents(truncated(), createAgentRunStore());
    expect(truncatedResult).toMatchObject({ truncated: true, snapshot: { status: 'error' } });

    const failed: AsyncIterable<unknown> = {
      [Symbol.asyncIterator]() {
        let first = true;
        return {
          next: async () => {
            if (first) {
              first = false;
              return { done: false, value: START };
            }
            throw new Error('connection lost');
          },
        };
      },
    };
    const failedResult = await consumeAgUiEvents(failed, createAgentRunStore());
    expect(failedResult.transportError).toMatchObject({ source: 'transport', message: 'connection lost' });
    expect(failedResult.snapshot.status).toBe('error');
  });
});

describe('an oversized AG-UI event is refused for its size alone', () => {
  const refusal = (event: unknown) => {
    const parsed = safeParseAgUiEvent(event);
    if (parsed.success) throw new Error('the event was accepted');
    return parsed.issues;
  };
  const tooMany = AG_UI_LIMITS.maxMessages + 1;

  it('when it holds more values than any accepted event may', () => {
    const issues = refusal({ type: 'MESSAGES_SNAPSHOT', messages: Array(300_000).fill({}) });
    expect(issues.map((issue) => issue.message)).toEqual(['AG-UI event exceeds its supported node limit.']);
  });

  it.each([
    [{ type: 'MESSAGES_SNAPSHOT', messages: Array(tooMany).fill({}) }, 'AG-UI message collection exceeds its supported limit.'],
    [{ ...START, input: { messages: Array(tooMany).fill({}) } }, 'AG-UI message collection exceeds its supported limit.'],
    [{ type: 'STATE_DELTA', delta: Array(tooMany).fill({}) }, 'AG-UI patch exceeds its supported operation limit.'],
    [{ type: 'ACTIVITY_DELTA', messageId: 'a', activityType: 'PLAN', patch: Array(tooMany).fill({}) }, 'AG-UI patch exceeds its supported operation limit.'],
  ])('when its main list is too long (%#)', (event, message) => {
    expect(refusal(event).map((issue) => issue.message)).toEqual([message]);
  });

  it('and a patch applied directly stops at its first bad operation', () => {
    let read = 0;
    const bad = { get op() { read += 1; return 'none'; } };
    const result = safeApplyJsonPatch({}, [{ op: 'add', path: '/a', value: 1 }, ...Array(1_000).fill(bad)] as never);
    expect(result).toMatchObject({ success: false, error: { operationIndex: 1 } });
    expect(read).toBeLessThan(10);
  });
});
