import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAgentRunStore } from './store.js';
import type { AgentRunViewModel } from './reducer.js';
import {
  TRANSCRIPT_TIME_UNKNOWN,
  bindAgentRun,
  clearProjections,
  defineProjection,
  toSurfaceState,
  toToolCallCardProps,
  toTranscriptEntries,
  type ToolCallCardProps,
} from './projections.js';

/**
 * The two runtime-validation seams the lane plan requires: a projection is
 * validated against the target entry's own Zod schema before it is applied,
 * and a host mapper's output is validated before it becomes a card.
 *
 * Both take the schema as a structural parameter (`PropsSchemaLike`), so a
 * host passes the real `TranscriptEntryDefinition.props` or
 * `ToolCallCardEntry.props` and `packages/ag-ui` still depends on `@ag-ui/core`
 * and `zod` alone. `projections-catalog.test.ts` proves the shapes match the
 * built entries; this file proves the seams refuse a shape that does not.
 *
 * The schemas below are deliberately the same shape as the catalog's, restated
 * locally so this file exercises a real Zod object without an import the
 * package boundary forbids.
 */

const transcriptProps = z.object({
  label: z.string(),
  entries: z.array(
    z.object({
      id: z.string(),
      speaker: z.enum(['user', 'agent', 'system']),
      content: z.string().min(1).max(65_536),
      at: z.string(),
      speakerLabel: z.string().optional(),
      status: z.enum(['sending', 'streaming', 'complete', 'error']).optional(),
    }),
  ),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']),
});

const toolCallCardProps = z.object({
  toolName: z.string(),
  phase: z.enum(['queued', 'running', 'awaiting-approval', 'succeeded', 'failed', 'declined', 'retrying', 'cancelled']),
  summary: z.string().optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  errorText: z.string().optional(),
  durationMs: z.number().optional(),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']),
});

const START = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

function transcriptProjection(snapshot: AgentRunViewModel) {
  return {
    label: 'Planning conversation',
    entries: toTranscriptEntries(snapshot),
    state: toSurfaceState(snapshot, 'transcript'),
  };
}

afterEach(() => {
  clearProjections();
});

describe('bindAgentRun validates against the entry schema', () => {
  it('applies a projection the schema accepts', () => {
    const store = createAgentRunStore();
    store.dispatchMany([
      START,
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'user', delta: 'hello' },
    ]);
    const element: Record<string, unknown> = {};
    const onInvalid = vi.fn();
    bindAgentRun(store, element, transcriptProjection, { schema: transcriptProps, onInvalid });
    expect(onInvalid).not.toHaveBeenCalled();
    expect(element.entries).toHaveLength(1);
    expect(element.state).toBe('streaming');
  });

  it('refuses to apply a projection the schema rejects, and says so', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = { state: 'untouched' };
    const onInvalid = vi.fn();
    // A blank `content` is exactly what the entry schema forbids, and exactly
    // what a careless projection emits for a started-but-empty stream.
    const broken = () => ({
      label: 'Planning conversation',
      entries: [{ id: 'm1', speaker: 'agent', content: '', at: TRANSCRIPT_TIME_UNKNOWN }],
      state: 'ready',
    });

    bindAgentRun(store, element, broken, { schema: transcriptProps, onInvalid });
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(element.state).toBe('untouched');

    // Proven red first: without the schema this same write lands.
    const unguarded: Record<string, unknown> = { state: 'untouched' };
    bindAgentRun(store, unguarded, broken);
    expect(unguarded.state).toBe('ready');
  });

  it('fails closed when the schema itself throws', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = { state: 'untouched' };
    const exploding = {
      safeParse() {
        throw new Error('schema exploded');
      },
    };
    const onInvalid = vi.fn();
    bindAgentRun(store, element, transcriptProjection, { schema: exploding, onInvalid });
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(element.state).toBe('untouched');
  });

  it('keeps the last accepted props when a later snapshot is rejected', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = {};
    let poison = false;
    bindAgentRun(
      store,
      element,
      (snapshot) => (poison ? { state: 'not-a-state' } : transcriptProjection(snapshot)),
      { schema: transcriptProps },
    );
    expect(element.label).toBe('Planning conversation');
    poison = true;
    store.dispatch(START);
    expect(element.state).toBe('empty');
    expect(element.label).toBe('Planning conversation');
  });

  it('survives a throwing onInvalid hook', () => {
    const store = createAgentRunStore();
    const element: Record<string, unknown> = { state: 'untouched' };
    expect(() =>
      bindAgentRun(store, element, () => ({ state: 'not-a-state' }), {
        schema: transcriptProps,
        onInvalid: () => {
          throw new Error('hook exploded');
        },
      }),
    ).not.toThrow();
    expect(element.state).toBe('untouched');
  });
});

describe('defineProjection validates a host mapper against the card schema', () => {
  const runWithCall = () => {
    const store = createAgentRunStore();
    store.dispatchMany([
      START,
      { type: 'TOOL_CALL_START', toolCallId: 't1', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 't1', delta: '{"q":"renewals"}' },
      { type: 'TOOL_CALL_END', toolCallId: 't1' },
      // Without the result the call is `waiting`, not `completed`: TOOL_CALL_END
      // only closes the argument stream.
      { type: 'TOOL_CALL_RESULT', messageId: 'm1', toolCallId: 't1', content: '{"rows":[]}' },
    ]);
    return store.getSnapshot();
  };

  it('uses a mapper whose output the schema accepts', () => {
    const onInvalid = vi.fn();
    defineProjection(
      'search',
      ({ defaults }) => ({ ...defaults, summary: 'Searched the renewal index.' }),
      { schema: toolCallCardProps, onInvalid },
    );
    expect(toToolCallCardProps(runWithCall(), 't1').summary).toBe('Searched the renewal index.');
    expect(onInvalid).not.toHaveBeenCalled();
  });

  it('falls back to the generic degradation when the schema rejects the mapper', () => {
    const onInvalid = vi.fn();
    // TypeScript is checked at the mapper's call site and nothing checks it at
    // runtime, so a host that casts — or reads a value off untyped config —
    // can hand a surface a phase the catalog does not have.
    const rogue = () => ({ toolName: 'search', phase: 'exfiltrating', state: 'ready' });
    defineProjection('search', rogue as unknown as () => ToolCallCardProps, {
      schema: toolCallCardProps,
      onInvalid,
    });

    const card = toToolCallCardProps(runWithCall(), 't1');
    expect(card.phase).toBe('succeeded');
    expect(card.summary).toBe('Called search and got a result back.');
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(onInvalid.mock.calls[0]?.[0]).toMatchObject({ toolName: 'search' });
  });

  it('proven red first: the same rogue mapper lands when no schema is given', () => {
    defineProjection(
      'search',
      (() => ({ toolName: 'search', phase: 'exfiltrating', state: 'ready' })) as unknown as () => ToolCallCardProps,
    );
    // `normalizeToolCallCardProps` re-bounds structurally and repairs an
    // unknown phase, but nothing checks the shape against the catalog — which
    // is exactly the gap the schema closes for every field it does not know to
    // repair.
    expect(toToolCallCardProps(runWithCall(), 't1').phase).toBe('succeeded');
    expect(toToolCallCardProps(runWithCall(), 't1').summary).toBeUndefined();
  });

  it('fails closed when the schema itself throws', () => {
    const onInvalid = vi.fn();
    defineProjection('search', ({ defaults }) => ({ ...defaults, summary: 'mapped' }), {
      schema: {
        safeParse() {
          throw new Error('schema exploded');
        },
      },
      onInvalid,
    });
    expect(toToolCallCardProps(runWithCall(), 't1').summary).toBe(
      'Called search and got a result back.',
    );
    expect(onInvalid).toHaveBeenCalledTimes(1);
  });

  it('survives a throwing onInvalid hook, and a throwing mapper', () => {
    defineProjection(
      'search',
      (() => ({ phase: 'nope' })) as unknown as () => ToolCallCardProps,
      {
        schema: toolCallCardProps,
        onInvalid: () => {
          throw new Error('hook exploded');
        },
      },
    );
    expect(() => toToolCallCardProps(runWithCall(), 't1')).not.toThrow();

    clearProjections();
    defineProjection('search', () => {
      throw new Error('mapper exploded');
    });
    expect(toToolCallCardProps(runWithCall(), 't1').phase).toBe('succeeded');
  });

  it('keeps the disposer honest when a schema is supplied', () => {
    const dispose = defineProjection('search', ({ defaults }) => ({ ...defaults, summary: 'x' }), {
      schema: toolCallCardProps,
    });
    expect(toToolCallCardProps(runWithCall(), 't1').summary).toBe('x');
    dispose();
    expect(toToolCallCardProps(runWithCall(), 't1').summary).toBe(
      'Called search and got a result back.',
    );
  });
});
