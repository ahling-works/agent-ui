import { describe, expect, it } from 'vitest';
import {
  AG_UI_EVENT_TYPES,
  AG_UI_LIMITS,
  OFFICIAL_AG_UI_CORE_VERSION,
  AgUiProtocolValidationError,
  parseAgUiEvent,
  parseAgUiEventJson,
  safeParseAgUiEvent,
  safeParseAgUiEventJson,
} from './protocol.js';

describe('AG-UI protocol boundary', () => {
  it('pins the official stable core and exposes its complete event vocabulary', () => {
    expect(OFFICIAL_AG_UI_CORE_VERSION).toBe('1.0.5');
    expect(AG_UI_EVENT_TYPES).toContain('RUN_STARTED');
    expect(AG_UI_EVENT_TYPES).toContain('ACTIVITY_DELTA');
    expect(AG_UI_EVENT_TYPES).toContain('REASONING_ENCRYPTED_VALUE');
    expect(new Set(AG_UI_EVENT_TYPES).size).toBe(AG_UI_EVENT_TYPES.length);
  });

  it('parses and normalizes official defaults', () => {
    expect(parseAgUiEvent({ type: 'TEXT_MESSAGE_START', messageId: 'm1' })).toMatchObject({
      role: 'assistant',
    });
    expect(
      parseAgUiEvent({
        type: 'ACTIVITY_SNAPSHOT',
        messageId: 'a1',
        activityType: 'PLAN',
        content: {},
      }),
    ).toMatchObject({ replace: true });
  });

  it('accepts and normalizes the cross-language null parentMessageId shape', () => {
    const event = parseAgUiEvent({
      type: 'TOOL_CALL_START',
      toolCallId: 't1',
      toolCallName: 'search',
      parentMessageId: null,
    });
    expect(event).toHaveProperty('parentMessageId', undefined);
  });

  it('accepts interrupt outcomes and requires at least one interrupt', () => {
    expect(
      safeParseAgUiEvent({
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: {
          type: 'interrupt',
          interrupts: [{ id: 'approval', reason: 'tool_call', message: 'Approve?' }],
        },
      }).success,
    ).toBe(true);
    expect(
      safeParseAgUiEvent({
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: { type: 'interrupt', interrupts: [] },
      }).success,
    ).toBe(false);
  });

  it('parses the stable resume contract on a captured run input', () => {
    const event = parseAgUiEvent({
      type: 'RUN_STARTED',
      threadId: 'thread',
      runId: 'resume-run',
      input: {
        threadId: 'thread',
        runId: 'resume-run',
        state: { paused: true },
        messages: [],
        tools: [{ name: 'approve', description: 'Request approval.' }],
        context: [],
        forwardedProps: {},
        resume: [{ interruptId: 'approval', status: 'resolved', payload: { approved: true } }],
      },
    });
    expect(event).toMatchObject({
      input: {
        resume: [{ interruptId: 'approval', status: 'resolved', payload: { approved: true } }],
      },
    });
  });

  it('strengthens the official any[] delta boundary with RFC 6902 operation validation', () => {
    const result = safeParseAgUiEvent({
      type: 'STATE_DELTA',
      delta: [{ op: 'mutate', path: '/unsafe', value: true }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues[0]).toMatchObject({ code: 'invalid-event', eventType: 'STATE_DELTA' });
    }
  });

  it('returns structured validation failures without throwing', () => {
    const result = safeParseAgUiEvent({ type: 'TEXT_MESSAGE_CONTENT', delta: 'missing id' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.issues).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'invalid-event' })]),
      );
    }
  });

  it('parses JSON and distinguishes syntax failures from event failures', () => {
    expect(parseAgUiEventJson('{"type":"TEXT_MESSAGE_END","messageId":"m1"}')).toMatchObject({
      type: 'TEXT_MESSAGE_END',
    });
    const oversized = JSON.stringify({ type: 'CUSTOM', name: 'x', value: 'a'.repeat(AG_UI_LIMITS.maxJsonFrameCharacters) });
    expect(safeParseAgUiEventJson(oversized)).toEqual({
      success: false,
      issues: [{ code: 'invalid-json', message: 'AG-UI JSON frame exceeds its supported size limit.', path: [] }],
    });
    const malformed = safeParseAgUiEventJson('{');
    expect(malformed.success).toBe(false);
    if (!malformed.success) expect(malformed.issues[0]?.code).toBe('invalid-json');
  });

  it('throws an owned error rather than an SDK error', () => {
    expect(() => parseAgUiEvent({ type: 'NOPE' })).toThrow(AgUiProtocolValidationError);
  });

  it('never throws for hostile getters or proxies', () => {
    const getter = {};
    Object.defineProperty(getter, 'type', {
      get() {
        throw new Error('hostile getter');
      },
    });
    const proxy = new Proxy(
      {},
      {
        get() {
          throw new Error('hostile proxy');
        },
      },
    );
    expect(() => safeParseAgUiEvent(getter)).not.toThrow();
    expect(() => safeParseAgUiEvent(proxy)).not.toThrow();
    expect(safeParseAgUiEvent(getter).success).toBe(false);
    expect(safeParseAgUiEvent(proxy).success).toBe(false);
  });

  it('rejects non-JSON patch payloads, missing values, and cycles', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    for (const value of [undefined, Number.NaN, Number.POSITIVE_INFINITY, () => undefined, cyclic]) {
      expect(
        safeParseAgUiEvent({
          type: 'STATE_DELTA',
          delta: [{ op: 'add', path: '/value', value }],
        }).success,
      ).toBe(false);
    }
    expect(
      safeParseAgUiEvent({ type: 'STATE_DELTA', delta: [{ op: 'add', path: '/value' }] }).success,
    ).toBe(false);
  });

  it('accepts stable run inputs that omit any-typed state and forwardedProps', () => {
    expect(
      safeParseAgUiEvent({
        type: 'RUN_STARTED',
        threadId: 'thread',
        runId: 'run',
        input: { threadId: 'thread', runId: 'run', messages: [], tools: [], context: [] },
      }).success,
    ).toBe(true);
  });
});
