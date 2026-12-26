import type {
  AgentMessageRole,
  AgentMessageView,
  AgentRunViewModel,
  AgentStepView,
  AgentToolCallView,
} from './reducer.js';
import type { AgentRunStore, AgentRunUnsubscribe } from './store.js';

/**
 * Projections turn one run snapshot into the props a catalog surface accepts.
 *
 * They are the only place where "what the agent did" becomes "what a person
 * sees", and they are deliberately one-directional and pure: snapshot in,
 * plain data out. Nothing here imports `@ahling_dev/agent-ui-core` — the props
 * types below are framework-owned and structurally match the catalog's Zod
 * schemas, so the package keeps its two runtime dependencies and a host can
 * project a run without ever loading a component. `projections-catalog.test.ts` parses
 * every mapper's output with the real catalog schemas so the two cannot drift.
 *
 * Nothing reads a clock or mints an identifier, so the same snapshot always
 * projects to the same props.
 */

/** The six designed surface states every catalog component renders. */
export type ProjectedSurfaceState =
  | 'loading'
  | 'streaming'
  | 'empty'
  | 'error'
  | 'offline'
  | 'ready';

/** Where a call has got to, in the catalog's vocabulary rather than the protocol's. */
export type ProjectedToolPhase =
  | 'queued'
  | 'running'
  | 'awaiting-approval'
  | 'succeeded'
  | 'failed'
  | 'declined'
  | 'retrying'
  | 'cancelled';

/** Structurally the `aui-tool-call-card` props. */
export interface ToolCallCardProps {
  readonly toolName: string;
  readonly phase: ProjectedToolPhase;
  readonly summary?: string;
  readonly input?: unknown;
  readonly output?: unknown;
  readonly errorText?: string;
  readonly durationMs?: number;
  readonly state: ProjectedSurfaceState;
}

/** Structurally one entry of the `aui-transcript` `entries` prop. */
export interface TranscriptEntryProps {
  readonly id: string;
  readonly speaker: 'user' | 'agent' | 'system';
  readonly content: string;
  readonly at: string;
  readonly speakerLabel?: string;
  readonly status?: 'sending' | 'streaming' | 'complete' | 'error';
}

/** A timeline entry's secondary visual role, in the catalog's vocabulary. */
export type ProjectedTimelineTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

/** Structurally one entry of the `aui-timeline` `entries` prop. */
export interface TimelineEntryProps {
  readonly id: string;
  readonly title: string;
  readonly at: string;
  readonly actor?: string;
  readonly detail?: string;
  readonly tone?: ProjectedTimelineTone;
}

/** Structurally the `aui-reasoning-panel` props. */
export interface ReasoningPanelProps {
  readonly label: string;
  readonly summary: string;
  readonly detail?: string;
  readonly open: boolean;
  readonly state: ProjectedSurfaceState;
}

/** Structurally one entry of the `aui-task-list` `tasks` prop. */
export interface TaskListItemProps {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly status?: 'pending' | 'current' | 'completed' | 'blocked';
  readonly assignee?: string;
  readonly progress?: number;
}

/**
 * Bounds copied from the catalog schemas. They are asserted against the built
 * components in `projections-catalog.test.ts`; a projection must never hand a
 * surface a value its own schema would reject.
 */
export const PROJECTION_LIMITS = Object.freeze({
  transcriptEntries: 1_000,
  transcriptContentCharacters: 65_536,
  reasoningLabelCharacters: 200,
  reasoningSummaryCharacters: 2_000,
  reasoningDetailCharacters: 20_000,
  taskTitleCharacters: 512,
  taskDescriptionCharacters: 4_096,
  toolSummaryCharacters: 512,
  timelineEntries: 1_000,
  timelineTitleCharacters: 512,
  timelineDetailCharacters: 2_000,
  toolErrorCharacters: 2_000,
});

/** The label the reasoning projection gives the panel when the host supplies none. */
export const DEFAULT_REASONING_LABEL = 'Reasoning';

/**
 * The time a turn carries when the run records none.
 *
 * It must not be blank. The Transcript's Zod schema accepts `at: ''`, but the
 * shipped component's own `isEntry` (`transcript.ts:104-116`) requires
 * `at.trim() !== ''`, and `stateKind` (`transcript.ts:178`) sends the WHOLE
 * component to `error` if any entry fails it -- so a blank time does not
 * degrade one turn, it replaces the entire conversation with an error block.
 * Proven by mounting the built element in `projections-render.test.ts`;
 * parsing the schema cannot see it, because the schema is not the component's
 * runtime validator.
 *
 * The snapshot has no time to give: `AgentMessageView` (`reducer.ts:25-35`)
 * carries no timestamp even though `AgUiEvent` allows one. Reading the clock
 * here would break determinism, so the placeholder is deliberate -- pass
 * `options.at` whenever the host knows the real time.
 */
export const TRANSCRIPT_TIME_UNKNOWN = '—';

/**
 * The same placeholder, under a name that reads correctly on a surface that is
 * not the transcript. Both surfaces reject a blank time the same way, so they
 * share one value rather than drifting apart.
 */
const TIME_UNKNOWN = TRANSCRIPT_TIME_UNKNOWN;

/**
 * Epoch milliseconds as ISO 8601, or the placeholder when there is no time.
 *
 * ISO is the deterministic rendering: the same snapshot always produces the
 * same string. A relative time ("2 minutes ago") reads better on a timeline
 * and deliberately is not built here — it needs a clock, and a projection that
 * read one would stop being a pure function of the snapshot. A host that wants
 * one passes its own formatter and gets the raw epoch value.
 *
 * Out-of-range and non-finite values degrade to the placeholder instead of
 * throwing: `new Date(1e20).toISOString()` is a `RangeError`, and a projection
 * that throws costs the reader the whole surface.
 */
function isoTime(at: number | undefined): string {
  if (typeof at !== 'number' || !Number.isFinite(at)) return TIME_UNKNOWN;
  try {
    return new Date(at).toISOString();
  } catch {
    return TIME_UNKNOWN;
  }
}

const ELLIPSIS = '…';

/** Truncates on a whole code point so a bound never splits a surrogate pair. */
function bounded(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}${ELLIPSIS}`;
}

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  return value.trim().length === 0 ? undefined : value;
}

// ---------------------------------------------------------------------------
// Tool calls
// ---------------------------------------------------------------------------

/** What a host-registered mapper is given: never the raw protocol, only the view. */
export interface ToolCallProjectionInput {
  readonly toolCall: AgentToolCallView;
  readonly snapshot: AgentRunViewModel;
  /** The generic degradation this tool would get with no mapper registered. */
  readonly defaults: ToolCallCardProps;
}

/** A host-supplied mapper for one tool name. */
export type ToolCallProjectionMapper = (input: ToolCallProjectionInput) => ToolCallCardProps;

/**
 * A catalog entry's own props schema, structurally.
 *
 * Zod's `ZodType` satisfies this, so a host passes `ToolCallCardEntry.props`
 * straight in and the projection is checked against the REAL catalog schema —
 * without this package taking a dependency on the one that owns it.
 * `packages/ag-ui` depends on `@ag-ui/core` and `zod` only, it has no view
 * layer, and the edge would pull `lit` into every one of its consumers.
 */
export interface PropsSchemaLike {
  safeParse(value: unknown): { readonly success: boolean; readonly error?: unknown };
}

/** What a rejected projection reports. */
export interface ProjectionRejection {
  readonly toolName: string;
  readonly props: ToolCallCardProps;
  readonly error: unknown;
}

export interface ToolCallProjectionOptions {
  /**
   * The `ToolCallCard` entry's own props schema. When present, a mapper's
   * output is parsed with it and a rejected result **falls back to the generic
   * degradation** rather than reaching a component. A mapper is ordinary host
   * code; TypeScript checks it at the call site and nothing checks it at
   * runtime, so without this a mapper can hand a surface a shape its own
   * schema forbids.
   */
  readonly schema?: PropsSchemaLike;
  /** Called when `schema` rejects a mapper's output, instead of applying it. */
  readonly onInvalid?: (rejection: ProjectionRejection) => void;
}

interface RegisteredProjection {
  readonly mapper: ToolCallProjectionMapper;
  readonly options: ToolCallProjectionOptions;
}

const projectionRegistry = new Map<string, RegisteredProjection>();

/**
 * Registers a tool-specific mapper. Hosts own the vocabulary of their own
 * tools; the framework owns only the degradation. Returns a disposer so a
 * host can unregister without reaching into the registry.
 *
 * Pass `options.schema` to have the mapper's output validated against the
 * catalog entry before it is used. This is independent of any component
 * resolver: a resolver decides WHICH entry a tool renders as, a mapper decides
 * WHAT that card says, and neither needs the other.
 */
export function defineProjection(
  toolName: string,
  mapper: ToolCallProjectionMapper,
  options: ToolCallProjectionOptions = {},
): AgentRunUnsubscribe {
  const key = toolName.trim();
  if (key.length === 0) throw new TypeError('A projection needs a non-empty tool name.');
  const registered: RegisteredProjection = { mapper, options };
  projectionRegistry.set(key, registered);
  return () => {
    if (projectionRegistry.get(key) === registered) projectionRegistry.delete(key);
  };
}

/** The mapper registered for a tool name, if any. */
export function getProjection(toolName: string): ToolCallProjectionMapper | undefined {
  return projectionRegistry.get(toolName.trim())?.mapper;
}

/** Whether a tool name has a host mapper; an unmapped name degrades generically. */
export function hasProjection(toolName: string): boolean {
  return projectionRegistry.has(toolName.trim());
}

/** Empties the registry. Hosts use it on teardown; tests use it for isolation. */
export function clearProjections(): void {
  projectionRegistry.clear();
}

const PHASE_BY_STATUS = {
  streaming: 'queued',
  waiting: 'running',
  completed: 'succeeded',
  error: 'failed',
} as const satisfies Record<AgentToolCallView['status'], ProjectedToolPhase>;

const TOOL_PHASES: readonly ProjectedToolPhase[] = [
  'queued',
  'running',
  'awaiting-approval',
  'succeeded',
  'failed',
  'declined',
  'retrying',
  'cancelled',
];

const SURFACE_STATES: readonly ProjectedSurfaceState[] = [
  'loading',
  'streaming',
  'empty',
  'error',
  'offline',
  'ready',
];

function isUnfinished(toolCall: AgentToolCallView): boolean {
  return toolCall.status === 'streaming' || toolCall.status === 'waiting';
}

/**
 * Where one step has got to.
 *
 * A run that ended in failure leaves its open calls at `failed` — "Did not
 * complete" is exactly what is known about them, and the phase, not the state,
 * is the lever that carries a run outcome onto a card. An interrupt naming the
 * call is the protocol's own approval signal, and the only thing that makes a
 * call `awaiting-approval`: `waiting` on its own means the arguments are
 * complete and the result has not arrived, which is not the same as blocking
 * on a person.
 */
function toolCallPhase(
  toolCall: AgentToolCallView,
  snapshot: AgentRunViewModel,
): ProjectedToolPhase {
  if (toolCall.status === 'error') return 'failed';
  if (isUnfinished(toolCall) && awaitsApproval(snapshot, toolCall.id)) return 'awaiting-approval';
  if (snapshot.status === 'error' && isUnfinished(toolCall)) return 'failed';
  if (snapshot.status === 'cancelled' && isUnfinished(toolCall)) return 'cancelled';
  return PHASE_BY_STATUS[toolCall.status];
}

function awaitsApproval(snapshot: AgentRunViewModel, toolCallId: string): boolean {
  return snapshot.interrupts.some((interrupt) => interrupt.toolCallId === toolCallId);
}

/**
 * A card's own state, which is about this one step rather than the run.
 *
 * `error` means what the card's copy says it means — "The step arrived without
 * a name or a result" (`tool-call-card.ts:36-40`) — so it is reserved for a
 * malformed call and never borrowed for a run failure, which the phase already
 * carries. `empty` ("Nothing has been called on this turn") is a statement
 * about the surface, not about a card that by definition has a call; it comes
 * from `toSurfaceState(snapshot, 'toolCalls')` instead.
 */
function toolCallState(
  toolCall: AgentToolCallView,
  snapshot: AgentRunViewModel,
): ProjectedSurfaceState {
  if (toolCall.status === 'error') return 'error';
  if (snapshot.error?.source === 'transport' && isUnfinished(toolCall)) return 'offline';
  const named = nonEmpty(toolCall.name) !== undefined;
  if (toolCall.status === 'streaming') {
    return named || toolCall.argumentsText.length > 0 ? 'streaming' : 'loading';
  }
  return named ? 'ready' : 'error';
}

/**
 * The raw arguments a card may show. Parsed JSON when the tool sent valid
 * JSON, otherwise the argument text itself — never dropped, never widened,
 * and never fed to a transcript.
 */
function toolInput(toolCall: AgentToolCallView): unknown {
  if (toolCall.arguments !== undefined) return toolCall.arguments;
  return nonEmpty(toolCall.argumentsText);
}

/** The generic, tool-agnostic degradation: name it, show the args, collapsed. */
function defaultToolCallCardProps(
  toolCall: AgentToolCallView,
  snapshot: AgentRunViewModel,
): ToolCallCardProps {
  const phase = toolCallPhase(toolCall, snapshot);
  const input = toolInput(toolCall);
  const output = toolCall.status === 'error' ? undefined : nonEmpty(toolCall.result);
  const errorText =
    toolCall.status === 'error'
      ? bounded(
          nonEmpty(toolCall.result) ?? snapshot.error?.message ?? 'The step did not complete.',
          PROJECTION_LIMITS.toolErrorCharacters,
        )
      : undefined;
  const state = toolCallState(toolCall, snapshot);
  const durationMs = toolCallDuration(toolCall);
  return {
    toolName: toolCall.name,
    phase,
    summary: bounded(genericSummary(toolCall, phase), PROJECTION_LIMITS.toolSummaryCharacters),
    ...(input === undefined ? {} : { input }),
    ...(output === undefined ? {} : { output }),
    ...(errorText === undefined ? {} : { errorText }),
    ...(durationMs === undefined ? {} : { durationMs }),
    state,
  };
}

/** Only a call timed at both ends has a duration; clocks that disagree give none. */
function toolCallDuration({ startedAt, finishedAt }: AgentToolCallView): number | undefined {
  if (startedAt === undefined || finishedAt === undefined || finishedAt < startedAt) return undefined;
  return finishedAt - startedAt;
}

/**
 * One plain line for a tool nobody has mapped. It never quotes the arguments:
 * raw JSON belongs in the card's collapsed payload, not in prose a person reads.
 */
function genericSummary(toolCall: AgentToolCallView, phase: ProjectedToolPhase): string {
  const name = nonEmpty(toolCall.name) ?? 'an unnamed step';
  if (phase === 'cancelled') return `Stopped ${name} before it finished.`;
  switch (toolCall.status) {
    case 'streaming':
      return `Preparing a call to ${name}.`;
    case 'waiting':
      return `Called ${name} and is waiting for the result.`;
    case 'completed':
      return `Called ${name} and got a result back.`;
    case 'error':
      return `Called ${name}, which did not complete.`;
  }
}

/** A mapper cannot widen the contract: its result is re-bounded before use. */
function normalizeToolCallCardProps(
  candidate: ToolCallCardProps,
  fallback: ToolCallCardProps,
): ToolCallCardProps {
  const summary = nonEmpty(candidate.summary);
  const errorText = nonEmpty(candidate.errorText);
  const durationMs =
    typeof candidate.durationMs === 'number' && Number.isFinite(candidate.durationMs)
      ? candidate.durationMs
      : undefined;
  return {
    toolName: typeof candidate.toolName === 'string' ? candidate.toolName : fallback.toolName,
    phase: TOOL_PHASES.includes(candidate.phase) ? candidate.phase : fallback.phase,
    ...(summary === undefined
      ? {}
      : { summary: bounded(summary, PROJECTION_LIMITS.toolSummaryCharacters) }),
    ...(candidate.input === undefined ? {} : { input: candidate.input }),
    ...(candidate.output === undefined ? {} : { output: candidate.output }),
    ...(errorText === undefined
      ? {}
      : { errorText: bounded(errorText, PROJECTION_LIMITS.toolErrorCharacters) }),
    ...(durationMs === undefined ? {} : { durationMs }),
    state: SURFACE_STATES.includes(candidate.state) ? candidate.state : fallback.state,
  };
}

/**
 * Projects one tool call onto `aui-tool-call-card` props.
 *
 * An unknown id projects the card's `empty` state rather than throwing. An
 * unmapped tool name degrades to the generic projection: the name verbatim, a
 * plain-language summary, and the raw arguments under `input`, which the card
 * keeps collapsed until a person asks for them.
 */
export function toToolCallCardProps(
  snapshot: AgentRunViewModel,
  toolCallId: string,
): ToolCallCardProps {
  const toolCall = snapshot.toolCalls.find((candidate) => candidate.id === toolCallId);
  if (toolCall === undefined) {
    return { toolName: '', phase: 'queued', state: 'empty' };
  }
  const defaults = defaultToolCallCardProps(toolCall, snapshot);
  const registered = projectionRegistry.get(toolCall.name);
  if (registered === undefined) return defaults;
  let mapped: ToolCallCardProps;
  try {
    mapped = registered.mapper({ toolCall, snapshot, defaults });
  } catch {
    // A host mapper is ordinary application code. A throw inside one must not
    // take the whole surface down: the generic degradation is always correct.
    return defaults;
  }
  // Schema FIRST, then normalize — deliberately in that order. Normalizing
  // first would repair `phase` and `state` from `defaults` before the schema
  // ever saw them, leaving the schema unable to reject anything normalize
  // already knows about and turning a required validation into a no-op. So the
  // catalog schema is the authority on SHAPE, and normalization is the
  // authority on BOUNDS the schema does not carry (summary and error length).
  if (registered.options.schema !== undefined) {
    const verdict = parseWith(registered.options.schema, mapped);
    if (!verdict.success) {
      try {
        registered.options.onInvalid?.({
          toolName: toolCall.name,
          props: mapped,
          error: verdict.error,
        });
      } catch {
        // A diagnostic hook cannot take the surface down either.
      }
      return defaults;
    }
  }
  return normalizeToolCallCardProps(mapped, defaults);
}

/** Fails closed: a schema that throws is as unusable as one that rejects. */
function parseWith(
  schema: PropsSchemaLike,
  value: unknown,
): { readonly success: boolean; readonly error?: unknown } {
  try {
    return schema.safeParse(value);
  } catch (error) {
    return { success: false, error };
  }
}

// ---------------------------------------------------------------------------
// Transcript
// ---------------------------------------------------------------------------

export interface TranscriptProjectionOptions {
  /**
   * Person-visible time or duration for one turn. The package never reads a
   * clock, so a host that wants real times supplies them. Defaults to
   * `TRANSCRIPT_TIME_UNKNOWN`; a blank or non-string return falls back to it,
   * because the component drops the whole conversation for a blank time.
   */
  readonly at?: (message: AgentMessageView, index: number) => string;
  /** Include `system` messages as `system` turns. Defaults to true. */
  readonly includeSystem?: boolean;
  /** Include `developer` instructions as `system` turns. Defaults to false. */
  readonly includeDeveloper?: boolean;
}

/**
 * A turn's time, never blank. A host callback that returns a blank or
 * non-string value falls back rather than poisoning the surface: this
 * projection is total, and one careless callback must not cost the reader the
 * whole conversation.
 */
function transcriptTime(
  at: TranscriptProjectionOptions['at'],
  message: AgentMessageView,
  index: number,
): string {
  // The message's own time is the default now that the reducer carries one
  // (`AgentMessageView.at`, taken from the event’s optional `timestamp`). It
  // narrows the placeholder to turns whose stream never stamped them; it does
  // not remove it, because the protocol’s timestamp is optional and a message
  // restored from a snapshot has no event to take one from.
  const fallback = isoTime(message.at);
  if (at === undefined) return fallback;
  const supplied = at(message, index);
  return typeof supplied === 'string' && supplied.trim().length > 0 ? supplied : fallback;
}

/** Roles absent from this table are never spoken back to a person. */
const SPEAKER_BY_ROLE: Partial<Record<AgentMessageRole, TranscriptEntryProps['speaker']>> = {
  user: 'user',
  assistant: 'agent',
  system: 'system',
  developer: 'system',
};

/**
 * Projects the conversation onto `aui-transcript` entries.
 *
 * Only roles a person is meant to read become turns. Tool messages never do:
 * a tool result is a payload, and a payload belongs in a card's collapsed
 * input or output, never as raw JSON in a conversation. Reasoning never does
 * either — it has its own panel, and carryover is opaque by contract.
 *
 * Three shapes the entry schema accepts but the shipped component rejects are
 * ruled out here, because each one costs the reader the whole conversation
 * rather than one turn (`transcript.ts:170-183` returns `error` for the
 * component, not for the entry): a blank `id`, a duplicate `id`, and more than
 * one streaming turn. Only the run's one active text message is marked
 * streaming, which is what the reducer's single `activeTextMessageId` means.
 */
export function toTranscriptEntries(
  snapshot: AgentRunViewModel,
  options: TranscriptProjectionOptions = {},
): readonly TranscriptEntryProps[] {
  const entries: TranscriptEntryProps[] = [];
  const at = options.at;
  const seen = new Set<string>();
  snapshot.messages.forEach((message, index) => {
    if (message.role === 'system' && options.includeSystem === false) return;
    if (message.role === 'developer' && options.includeDeveloper !== true) return;
    const speaker = SPEAKER_BY_ROLE[message.role];
    if (speaker === undefined) return;
    const id = typeof message.id === 'string' ? message.id : '';
    if (id.trim().length === 0 || seen.has(id)) return;
    const content = bounded(message.text, PROJECTION_LIMITS.transcriptContentCharacters);
    if (content.trim().length === 0) return;
    seen.add(id);
    const speakerLabel = nonEmpty(message.name);
    entries.push({
      id,
      speaker,
      content,
      at: transcriptTime(at, message, index),
      ...(speakerLabel === undefined ? {} : { speakerLabel }),
      status:
        message.status === 'streaming' && snapshot.activeTextMessageId === id
          ? 'streaming'
          : 'complete',
    });
  });
  return entries.length <= PROJECTION_LIMITS.transcriptEntries
    ? entries
    : entries.slice(entries.length - PROJECTION_LIMITS.transcriptEntries);
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

/**
 * The order this projection emits, which is NOT the component's default.
 *
 * `aui-timeline` defaults to `newest-first` because that is right for a live
 * feed; a run is read forwards, so these entries come out oldest-first and a
 * host must bind this constant to the element's `order` property. Getting it
 * wrong raises no error — the run simply reads backwards — which is why the
 * value is exported rather than left as prose in a doc comment.
 */
export const TIMELINE_PROJECTION_ORDER = 'oldest-first';

export interface TimelineProjectionOptions {
  /**
   * Renders one entry's epoch time. Defaults to ISO 8601, or
   * `TRANSCRIPT_TIME_UNKNOWN` where the run records no time. A blank or
   * non-string return falls back the same way, because a blank `at` sends the
   * WHOLE timeline to `error` (`timeline.ts:86-95,171-173`) rather than
   * degrading the one entry that carries it.
   */
  readonly at?: (at: number | undefined) => string;
  /** Include one entry per run step. Defaults to true. */
  readonly includeSteps?: boolean;
  /** Include one entry per tool call. Defaults to true. */
  readonly includeToolCalls?: boolean;
}

const TONE_BY_PHASE = {
  queued: 'info',
  running: 'info',
  'awaiting-approval': 'warning',
  succeeded: 'success',
  failed: 'danger',
  declined: 'warning',
  retrying: 'info',
  cancelled: 'neutral',
} as const satisfies Record<ProjectedToolPhase, ProjectedTimelineTone>;

/** Person-readable detail for a call, in the catalog's phase vocabulary. */
const DETAIL_BY_PHASE = {
  queued: 'Preparing the call',
  running: 'Waiting for the result',
  'awaiting-approval': 'Waiting for approval',
  succeeded: 'Completed',
  failed: 'Did not complete',
  declined: 'Declined',
  retrying: 'Trying again',
  cancelled: 'Cancelled',
} as const satisfies Record<ProjectedToolPhase, string>;

/**
 * A timeline id that has not been used yet.
 *
 * Identity is not decoration here: a duplicate id sends the whole component to
 * `error` (`timeline.ts:172`), so two steps sharing a name must not be able to
 * cost the reader the entire run. The suffix matches `toTaskListItems`.
 */
function uniqueEntryId(seen: Set<string>, candidate: string): string {
  let id = candidate;
  let occurrence = 1;
  while (seen.has(id)) {
    occurrence += 1;
    id = `${candidate}~${occurrence}`;
  }
  seen.add(id);
  return id;
}

/** The time on a message the run still holds, if it recorded one. */
function messageTime(snapshot: AgentRunViewModel, messageId: string | undefined): number | undefined {
  if (messageId === undefined) return undefined;
  return snapshot.messages.find((message) => message.id === messageId)?.at;
}

/**
 * When a call happened, borrowed from the messages that bracket it.
 *
 * A call carries no time of its own, but it is linked to the assistant turn
 * that emitted it (`parentMessageId`, set at `TOOL_CALL_START`) and, once it
 * finishes, to the message carrying its result — and those now carry `at`. So
 * the parent's time is the call's, and the result's is the fallback.
 *
 * The run's own `startedAt` is deliberately NOT the last resort. It would put
 * every untimed call at the moment the run began, which on an oldest-first
 * timeline renders a time EARLIER than the steps printed above it — a list
 * that visibly jumps backwards. The placeholder says "no time recorded", which
 * is both true and harmless; `snapshot.startedAt` would assert something false.
 */
function toolCallTime(
  snapshot: AgentRunViewModel,
  toolCall: AgentToolCallView,
): number | undefined {
  return (
    toolCall.startedAt ??
    messageTime(snapshot, toolCall.parentMessageId) ??
    messageTime(snapshot, toolCall.resultMessageId)
  );
}

function timelineTime(at: TimelineProjectionOptions['at'], value: number | undefined): string {
  const fallback = isoTime(value);
  if (at === undefined) return fallback;
  const supplied = at(value);
  return typeof supplied === 'string' && supplied.trim().length > 0 ? supplied : fallback;
}

/**
 * Projects a run onto `aui-timeline` entries.
 *
 * **The composition is the editorial decision this projection makes**, and it
 * belongs to the library rather than to each consumer: the run's own start,
 * then its steps, then its tool calls, then the run's end. Steps come before
 * calls because the steps are the plan the run announced and read as its
 * spine, while the calls are what that plan reached for.
 *
 * It is deliberately NOT a chronological merge, and cannot yet be one:
 * `AgentToolCallView` (`reducer.ts:45-56`) carries no timestamp at all, so
 * there is no key to interleave calls against steps on. If it gains one, this
 * becomes a merge — a behaviour change worth its own note, not a silent fix.
 *
 * Every entry is guaranteed a non-blank id, title and time, and a unique id,
 * because `isEntry` and the duplicate check in `stateKind`
 * (`timeline.ts:86-95,171-173`) fail the WHOLE component rather than the one
 * entry at fault — the same trap the transcript's blank `at` carries.
 *
 * Emits oldest-first: bind `TIMELINE_PROJECTION_ORDER` to the element's
 * `order`, which defaults to `newest-first`.
 */
export function toTimelineEntries(
  snapshot: AgentRunViewModel,
  options: TimelineProjectionOptions = {},
): readonly TimelineEntryProps[] {
  const entries: TimelineEntryProps[] = [];
  const seen = new Set<string>();
  const at = options.at;
  const title = (value: string) => bounded(value, PROJECTION_LIMITS.timelineTitleCharacters);
  const detail = (value: string | undefined) => {
    const text = nonEmpty(value);
    return text === undefined
      ? undefined
      : bounded(text, PROJECTION_LIMITS.timelineDetailCharacters);
  };

  const runDetail = detail(snapshot.runId);
  entries.push({
    id: uniqueEntryId(seen, 'run-started'),
    title: 'Run started',
    at: timelineTime(at, snapshot.startedAt),
    actor: 'agent',
    ...(runDetail === undefined ? {} : { detail: runDetail }),
    tone: 'info',
  });

  if (options.includeSteps !== false) {
    snapshot.steps.forEach((step, index) => {
      const name = nonEmpty(step.name) ?? `Step ${index + 1}`;
      entries.push({
        id: uniqueEntryId(seen, `step-${name}`),
        title: title(name),
        at: timelineTime(at, step.startedAt ?? snapshot.startedAt),
        actor: 'step',
        detail: step.status === 'complete' ? 'Complete' : 'Running',
        tone: step.status === 'complete' ? 'success' : 'info',
      });
    });
  }

  if (options.includeToolCalls !== false) {
    for (const toolCall of snapshot.toolCalls) {
      const phase = toolCallPhase(toolCall, snapshot);
      const name = nonEmpty(toolCall.name) ?? 'Unnamed step';
      entries.push({
        id: uniqueEntryId(seen, `tool-${nonEmpty(toolCall.id) ?? name}`),
        title: title(name),
        at: timelineTime(at, toolCallTime(snapshot, toolCall)),
        actor: 'tool',
        detail: DETAIL_BY_PHASE[phase],
        tone: TONE_BY_PHASE[phase],
      });
    }
  }

  const outcome = runTimelineOutcome(snapshot.status);
  if (outcome) {
    const message = detail(snapshot.error?.message);
    entries.push({
      id: uniqueEntryId(seen, 'run-finished'),
      title: outcome.title,
      at: timelineTime(at, snapshot.finishedAt),
      actor: 'agent',
      ...(message === undefined ? {} : { detail: message }),
      tone: outcome.tone,
    });
  }

  // Oldest-first, so the cap keeps the most recent history — the same end the
  // component's own window keeps.
  return entries.length <= PROJECTION_LIMITS.timelineEntries
    ? entries
    : entries.slice(entries.length - PROJECTION_LIMITS.timelineEntries);
}

function runTimelineOutcome(status: AgentRunViewModel['status']) {
  switch (status) {
    case 'completed': return { title: 'Run finished', tone: 'success' } as const;
    case 'cancelled': return { title: 'Run cancelled', tone: 'neutral' } as const;
    case 'error': return { title: 'Run failed', tone: 'danger' } as const;
    default: return undefined;
  }
}

// ---------------------------------------------------------------------------
// Reasoning
// ---------------------------------------------------------------------------

/**
 * Projects visible reasoning onto `aui-reasoning-panel` props.
 *
 * Only the provider's own visible summaries are read. `encryptedValue` is
 * opaque carryover a host stores and returns unread, so it never reaches a
 * prop; nothing here reconstructs a chain of thought.
 */
export function toReasoningPanelProps(snapshot: AgentRunViewModel): ReasoningPanelProps {
  const summaries = snapshot.reasoning
    .map((entry) => entry.summary.trim())
    .filter((summary) => summary.length > 0);
  const label = bounded(DEFAULT_REASONING_LABEL, PROJECTION_LIMITS.reasoningLabelCharacters);
  const state = toSurfaceState(snapshot, 'reasoning');
  if (summaries.length === 0) {
    return { label, summary: '', open: false, state };
  }
  const [first, ...rest] = summaries;
  const detail = rest.length === 0 ? undefined : rest.join('\n\n');
  return {
    label,
    summary: bounded(first ?? '', PROJECTION_LIMITS.reasoningSummaryCharacters),
    ...(detail === undefined
      ? {}
      : { detail: bounded(detail, PROJECTION_LIMITS.reasoningDetailCharacters) }),
    open: false,
    state,
  };
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

const TASK_STATUS_BY_STEP = {
  running: 'current',
  complete: 'completed',
} as const satisfies Record<AgentStepView['status'], TaskListItemProps['status']>;

/**
 * Projects the run's steps onto `aui-task-list` items.
 *
 * Step names are the host's own plan vocabulary, so they carry through
 * verbatim as both identity and title. A repeated name gets a suffixed id
 * rather than colliding, because the list reconciles on id.
 */
export function toTaskListItems(snapshot: AgentRunViewModel): readonly TaskListItemProps[] {
  const seen = new Map<string, number>();
  return snapshot.steps.map((step, index) => {
    const name = step.name.trim();
    const title = bounded(
      name.length === 0 ? `Step ${index + 1}` : name,
      PROJECTION_LIMITS.taskTitleCharacters,
    );
    const occurrence = (seen.get(title) ?? 0) + 1;
    seen.set(title, occurrence);
    const id = occurrence === 1 ? title : `${title}~${occurrence}`;
    const status = TASK_STATUS_BY_STEP[step.status];
    return {
      id,
      title,
      status,
      ...(status === 'completed' ? { progress: 100 } : {}),
    };
  });
}

/** The id of the one active task, for the list's `current` prop. */
export function activeTaskId(items: readonly TaskListItemProps[]): string {
  return items.find((item) => item.status === 'current')?.id ?? '';
}

// ---------------------------------------------------------------------------
// Shared state
// ---------------------------------------------------------------------------

/**
 * Bounds copied from `aui-state-panel`'s own schema, for the same reason the
 * others are: a projection must never hand a surface a value its own schema
 * would reject, and `projections-catalog.test.ts` parses this mapper's output
 * with the REAL entry so the two cannot drift apart silently.
 */
export const STATE_PANEL_PROJECTION_LIMITS = Object.freeze({
  fields: 200,
  changes: 50,
  path: 256,
  value: 512,
  summary: 240,
  conflict: 240,
  /** How deep the flattener walks before it summarises a branch as one row. */
  depth: 8,
});

/** The label the projection gives the panel when the host supplies none. */
export const DEFAULT_STATE_PANEL_LABEL = 'Shared state';

/**
 * The time a change carries when the run records none — which is always.
 *
 * `STATE_DELTA` (`protocol.ts`) has no timestamp field and the reducer keeps
 * no per-patch log, so a snapshot genuinely cannot say when a field moved.
 * Reading the clock here would break the determinism every projection in this
 * file is built on, so the placeholder is deliberate and follows exactly the
 * precedent `TRANSCRIPT_TIME_UNKNOWN` set: pass `options.at` whenever the host
 * knows the real time. It is a separate constant rather than a reuse because
 * the two gaps are different facts and a future host may fill one and not the
 * other.
 */
export const STATE_CHANGE_TIME_UNKNOWN = '—';

/** How a row moved between two snapshots, in the panel's vocabulary. */
export type StateChangeKind = 'added' | 'changed' | 'removed' | 'unchanged';

/** Structurally one entry of the `aui-state-panel` `fields` prop. */
export interface StatePanelFieldProps {
  readonly id: string;
  readonly path: string;
  readonly value: string;
  readonly change: StateChangeKind;
  readonly conflict: boolean;
}

/** Structurally one entry of the `aui-state-panel` `changes` prop. */
export interface StatePanelChangeProps {
  readonly id: string;
  readonly path: string;
  readonly change: StateChangeKind;
  readonly at: string;
  readonly summary?: string;
}

/** Structurally the `aui-state-panel` props. */
export interface StatePanelProps {
  readonly label: string;
  readonly fields: readonly StatePanelFieldProps[];
  readonly changes: readonly StatePanelChangeProps[];
  readonly conflict: string;
  readonly state: ProjectedSurfaceState;
}

/**
 * What the panel needs that ONE snapshot cannot carry.
 *
 * `AgentRunViewModel.state` is the patched value and nothing else — no delta
 * log, no per-field change record, no per-change time (`reducer.ts`
 * `STATE_SNAPSHOT` replaces it wholesale, `STATE_DELTA` patches and replaces
 * it). So "what changed" is a two-snapshot question and is asked as one, and
 * "when" is the host's to answer. Passing neither yields a correct panel with
 * every row `unchanged` and no history, which is the honest degradation.
 */
export interface StatePanelProjectionOptions {
  /** The panel's accessible name. Defaults to `DEFAULT_STATE_PANEL_LABEL`. */
  readonly label?: string;
  /** The snapshot before this one. Without it, no row can claim to have moved. */
  readonly previous?: AgentRunViewModel | undefined;
  /**
   * The `changes` this projection returned last time. New entries are
   * prepended to it and the result is bounded, so a host holds the history by
   * feeding the previous result back rather than by this file keeping state.
   */
  readonly history?: readonly StatePanelChangeProps[] | undefined;
  /** A human-visible time for the changes this call discovers. */
  readonly at?: string;
}

/** RFC 6901: `~` becomes `~0` and `/` becomes `~1`, in that order. */
function pointerSegment(key: string): string {
  return key.replace(/~/g, '~0').replace(/\//g, '~1');
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A leaf rendered as text, never as JSON.
 *
 * A branch the walk stops at is summarised by its SIZE rather than serialised:
 * `JSON.stringify` on an arbitrary state is unbounded output on a surface with
 * a 512-character cell, and a truncated brace-soup says less than "3 items".
 */
function renderLeaf(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return bounded(value, STATE_PANEL_PROJECTION_LIMITS.value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    return value.length === 1 ? '1 item' : `${value.length} items`;
  }
  if (isPlainRecord(value)) {
    const count = Object.keys(value).length;
    return count === 1 ? '1 field' : `${count} fields`;
  }
  // `undefined` and anything else JSON cannot carry. The reducer clones state
  // through `cloneJsonValue`, so this is unreachable from a real run and is
  // here so a hand-built snapshot degrades rather than throws.
  return '';
}

function flattenState(
  value: unknown,
  pointer: string,
  depth: number,
  into: Map<string, string>,
): void {
  if (into.size >= STATE_PANEL_PROJECTION_LIMITS.fields) return;
  const composite = Array.isArray(value) || isPlainRecord(value);
  const entries: [string, unknown][] = Array.isArray(value)
    ? value.map((item, index) => [String(index), item])
    : isPlainRecord(value)
      ? Object.entries(value)
      : [];

  if (!composite || entries.length === 0 || depth >= STATE_PANEL_PROJECTION_LIMITS.depth) {
    // The root itself can be a leaf. `/` is not a legal pointer for it, so a
    // scalar state is shown under the empty-document pointer's readable form.
    into.set(pointer === '' ? '/' : pointer, renderLeaf(value));
    return;
  }
  for (const [key, child] of entries) {
    if (into.size >= STATE_PANEL_PROJECTION_LIMITS.fields) return;
    flattenState(child, `${pointer}/${pointerSegment(key)}`, depth + 1, into);
  }
}

/** Every leaf of a snapshot's shared state, keyed by JSON pointer. */
function stateLeaves(snapshot: AgentRunViewModel): Map<string, string> {
  const leaves = new Map<string, string>();
  if (snapshot.state === undefined) return leaves;
  flattenState(snapshot.state, '', 0, leaves);
  return leaves;
}

/**
 * The patch the reducer refused, if any.
 *
 * A `STATE_DELTA` guarded by a `test` operation against a revision the state
 * has already moved past is rejected WHOLE and recorded as one
 * `invalid-patch` issue (`reducer.ts` `applyPatch`,
 * `fixtures/ag-ui/state-delta-out-of-order.json`). That issue is the only
 * stale-base signal a snapshot carries, and it is exactly the one the panel's
 * conflict marker exists to show — so the marker is derived, never guessed.
 */
function staleDeltaIssue(snapshot: AgentRunViewModel) {
  const issues = snapshot.validationIssues.filter(
    (issue) => issue.code === 'invalid-patch' && issue.eventType === 'STATE_DELTA',
  );
  return issues[issues.length - 1];
}

/** The pointers a refused patch named, so the rows it targeted can be marked. */
function conflictPointers(snapshot: AgentRunViewModel): Set<string> {
  const issue = staleDeltaIssue(snapshot);
  if (issue === undefined) return new Set();
  return new Set(
    issue.path.filter(
      (segment): segment is string => typeof segment === 'string' && segment.startsWith('/'),
    ),
  );
}

function changeSummary(kind: StateChangeKind, before: string | undefined, after: string | undefined): string | undefined {
  if (kind === 'changed' && before !== undefined && after !== undefined) {
    return bounded(`${before} to ${after}`, STATE_PANEL_PROJECTION_LIMITS.summary);
  }
  if (kind === 'added' && after !== undefined && after !== '') {
    return bounded(`Set to ${after}`, STATE_PANEL_PROJECTION_LIMITS.summary);
  }
  return undefined;
}

/**
 * Projects a run's shared state onto `aui-state-panel` props.
 *
 * Pure and total: the same snapshot and options always produce the same props,
 * nothing reads a clock, and no state a reducer can produce makes it throw. A
 * value too deep or too wide to show as rows is summarised by its size rather
 * than dropped, so the panel never claims a state has fewer fields than it has.
 */
export function toStatePanelProps(
  snapshot: AgentRunViewModel,
  options: StatePanelProjectionOptions = {},
): StatePanelProps {
  const label = nonEmpty(options.label) ?? DEFAULT_STATE_PANEL_LABEL;
  const current = stateLeaves(snapshot);
  const previous = options.previous === undefined ? undefined : stateLeaves(options.previous);
  const conflicts = conflictPointers(snapshot);
  const issue = staleDeltaIssue(snapshot);
  const at = nonEmpty(options.at) ?? STATE_CHANGE_TIME_UNKNOWN;

  const fields: StatePanelFieldProps[] = [];
  const discovered: StatePanelChangeProps[] = [];

  const record = (path: string, kind: StateChangeKind, before: string | undefined, after: string | undefined): void => {
    if (kind === 'unchanged') return;
    const summary = changeSummary(kind, before, after);
    discovered.push({
      id: `${path}@${snapshot.eventCount}`,
      path,
      change: kind,
      at,
      ...(summary === undefined ? {} : { summary }),
    });
  };

  for (const [path, value] of current) {
    const was = previous?.get(path);
    const kind: StateChangeKind =
      previous === undefined ? 'unchanged' : was === undefined ? 'added' : was === value ? 'unchanged' : 'changed';
    record(path, kind, was, value);
    fields.push({ id: path, path, value, change: kind, conflict: conflicts.has(path) });
  }

  // Removals last and with no value, because there is nothing left to show —
  // but dropping the row entirely would let a deletion pass unremarked, which
  // is the one change a person most needs to see.
  if (previous !== undefined) {
    for (const [path] of previous) {
      if (current.has(path) || fields.length >= STATE_PANEL_PROJECTION_LIMITS.fields) continue;
      record(path, 'removed', undefined, undefined);
      fields.push({ id: path, path, value: '', change: 'removed', conflict: conflicts.has(path) });
    }
  }

  // A repeat call on the same snapshot must not double the history, so an id
  // already held wins over the one just discovered.
  const held = new Set((options.history ?? []).map((entry) => entry.id));
  const changes = [...discovered.filter((entry) => !held.has(entry.id)), ...(options.history ?? [])].slice(
    0,
    STATE_PANEL_PROJECTION_LIMITS.changes,
  );

  return {
    label,
    fields: fields.slice(0, STATE_PANEL_PROJECTION_LIMITS.fields),
    changes,
    conflict: issue === undefined ? '' : bounded(issue.message, STATE_PANEL_PROJECTION_LIMITS.conflict),
    state: toSurfaceState(snapshot, 'state'),
  };
}

// ---------------------------------------------------------------------------
// Surface state
// ---------------------------------------------------------------------------

/** The catalog surfaces a run snapshot projects onto. */
export type AgentSurface = 'transcript' | 'toolCalls' | 'reasoning' | 'tasks' | 'state';

interface SurfaceContent {
  readonly hasContent: boolean;
  readonly streaming: boolean;
}

function surfaceContent(snapshot: AgentRunViewModel, surface: AgentSurface): SurfaceContent {
  switch (surface) {
    case 'transcript': {
      const entries = toTranscriptEntries(snapshot);
      return {
        hasContent: entries.length > 0,
        streaming: entries.some((entry) => entry.status === 'streaming'),
      };
    }
    case 'toolCalls':
      return {
        hasContent: snapshot.toolCalls.length > 0,
        streaming: snapshot.toolCalls.some((toolCall) => toolCall.status === 'streaming'),
      };
    case 'reasoning':
      return {
        hasContent: snapshot.reasoning.some((entry) => entry.summary.trim().length > 0),
        streaming: snapshot.reasoning.some((entry) => entry.status === 'streaming'),
      };
    case 'tasks': {
      const tasks = toTaskListItems(snapshot);
      return {
        hasContent: tasks.length > 0,
        streaming: tasks.some((task) => task.status === 'current'),
      };
    }
    case 'state': {
      const leaves = stateLeaves(snapshot);
      return {
        hasContent: leaves.size > 0,
        // There is no per-delta marker anywhere in the snapshot, so the honest
        // streaming signal for shared state is that the run has not finished:
        // while it runs, a STATE_DELTA can still arrive and change any row.
        streaming: leaves.size > 0 && snapshot.status === 'running',
      };
    }
    default:
      // Total against a cast from untyped host code: an unknown surface has
      // nothing to show rather than throwing inside a store listener.
      return { hasContent: false, streaming: false };
  }
}

/**
 * Which designed state a surface should render for this snapshot.
 *
 * The four projections above return content; two of them return no state at
 * all, and this is the one place a designed state is decided, so every host
 * decides it the same way. All five required states are reachable for all four
 * surfaces — proven by driving real event sequences in
 * `projections-totality.test.ts`, not asserted off this table.
 *
 * A transport failure outranks everything, because every surface's `offline`
 * copy both names the connection and promises to keep what already arrived —
 * "Showing messages received so far", "Its outcome is unknown until the
 * connection returns". That stays honest with content on screen.
 *
 * A run failure is deliberately not the same move. All four surfaces read
 * their `error` state as "the props I was handed are broken", not "the agent
 * failed": the transcript names a message missing its identity
 * (`transcript.ts:20-28`), the task list names inconsistent task data, the
 * reasoning panel names an absent summary, the card names a step with no name.
 * And only `loading`, `streaming` and `offline` retain what already arrived.
 * So `RUN_ERROR` reaches `error` only where the surface has nothing to show —
 * where the title ("Could not show this conversation") is true and the retry
 * action is right. With content on screen the surface stays `ready` and keeps
 * it; the run-level failure is the host's to render beside it, from
 * `snapshot.error`. Sending the surface to `error` there would state a wrong
 * reason AND discard the answer the person is reading.
 */
export function toSurfaceState(
  snapshot: AgentRunViewModel,
  surface: AgentSurface,
): ProjectedSurfaceState {
  if (snapshot.error?.source === 'transport') return 'offline';
  const { hasContent, streaming } = surfaceContent(snapshot, surface);
  const failed = snapshot.status === 'error' || snapshot.error !== undefined;
  if (failed && !hasContent) return 'error';
  if (streaming) return 'streaming';
  if (!hasContent) return snapshot.status === 'running' ? 'loading' : 'empty';
  return 'ready';
}

// ---------------------------------------------------------------------------
// Binding
// ---------------------------------------------------------------------------

const MAX_EQUALITY_DEPTH = 32;

/**
 * Structural equality over projected props. Bounded in depth so a host mapper
 * that returns a deep or cyclic value costs a re-assignment, never a hang.
 */
function deepEqual(left: unknown, right: unknown, depth = 0): boolean {
  if (Object.is(left, right)) return true;
  if (depth >= MAX_EQUALITY_DEPTH) return false;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) {
    return false;
  }
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) return false;
    return left.every((value, index) => deepEqual(value, right[index], depth + 1));
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(rightRecord, key) &&
      deepEqual(leftRecord[key], rightRecord[key], depth + 1),
  );
}

/**
 * Whether the entry's schema accepts these props. Fails closed: a schema that
 * throws is as unusable as one that rejects, and neither reaches the element.
 */
function accepts(
  schema: PropsSchemaLike,
  props: Record<string, unknown>,
  snapshot: AgentRunViewModel,
  options: BindAgentRunOptions,
): boolean {
  const result = parseWith(schema, props);
  if (result.success) return true;
  try {
    options.onInvalid?.({ snapshot, props, error: result.error });
  } catch {
    // A diagnostic hook cannot be allowed to break the binding.
  }
  return false;
}

/** Any snapshot-to-props mapping a host wants bound to an element. */
export type AgentRunProjection<TProps extends Record<string, unknown>> = (
  snapshot: AgentRunViewModel,
) => TProps;

export interface BindAgentRunOptions {
  /** Assign from the current snapshot before the first event. Defaults to true. */
  readonly immediate?: boolean;
  /** Replaces the default bounded structural comparison. */
  readonly equals?: (left: unknown, right: unknown) => boolean;
  /** Receives a throw from the projection; the last assigned props stand. */
  readonly onError?: (error: unknown) => void;
  /**
   * The target entry's own props schema. When present, a projection that fails
   * it is reported and **not applied** — a half-written element is worse than
   * an unchanged one, and the catalog entry is the authority on its own shape.
   * Structural, so a host passes `TranscriptEntryDefinition.props` without this
   * package depending on the one that owns it.
   */
  readonly schema?: PropsSchemaLike;
  /** Receives a projection the schema rejected; the last assigned props stand. */
  readonly onInvalid?: (rejection: BindingRejection) => void;
}

/** What a rejected binding reports. */
export interface BindingRejection {
  readonly snapshot: AgentRunViewModel;
  readonly props: Record<string, unknown>;
  readonly error: unknown;
}

/**
 * Subscribes to a store, projects each snapshot, and assigns the result onto
 * an element.
 *
 * Assignment is plain property assignment — no attributes, no `document`, no
 * custom-element registry — so it drives a Lit element, a plain object, or a
 * test double identically, and it runs outside a browser. A property is
 * assigned only when its projected value differs from the last one assigned,
 * so an unchanged prop never triggers a re-render.
 *
 * The binding owns every key it has assigned, not just the keys of the newest
 * result: a key this binding assigned that is absent from a later projection
 * is assigned `undefined`, so a prop a projection stops producing — the
 * conditional-spread idiom `...(x === undefined ? {} : { x })` makes that
 * ordinary — clears instead of leaving a stale value on the element. Keys the
 * binding never assigned are left alone. Returns the unsubscribe.
 */
export function bindAgentRun<TProps extends Record<string, unknown>>(
  store: AgentRunStore,
  element: object,
  projection: AgentRunProjection<TProps>,
  options: BindAgentRunOptions = {},
): AgentRunUnsubscribe {
  const equals = options.equals ?? ((left: unknown, right: unknown) => deepEqual(left, right));
  const target = element as Record<string, unknown>;
  const assigned = new Map<string, unknown>();
  let disposed = false;

  const apply = (snapshot: AgentRunViewModel): void => {
    if (disposed) return;
    let props: TProps;
    try {
      props = projection(snapshot);
    } catch (error) {
      try {
        options.onError?.(error);
      } catch {
        // A diagnostic hook cannot be allowed to break the binding.
      }
      return;
    }
    if (options.schema !== undefined && !accepts(options.schema, props, snapshot, options)) return;
    for (const [key, value] of Object.entries(props)) {
      if (assigned.has(key) && equals(assigned.get(key), value)) continue;
      assigned.set(key, value);
      target[key] = value;
    }
    // A key this binding assigned but that the newest projection no longer
    // carries is cleared rather than left standing. Only keys this binding
    // owns are touched, and a key already cleared is not re-assigned.
    for (const key of [...assigned.keys()]) {
      if (Object.prototype.hasOwnProperty.call(props, key)) continue;
      const previous = assigned.get(key);
      assigned.delete(key);
      if (previous === undefined) continue;
      target[key] = undefined;
    }
  };

  const unsubscribe = store.subscribe(apply);
  if (options.immediate !== false) apply(store.getSnapshot());
  return () => {
    disposed = true;
    unsubscribe();
  };
}
