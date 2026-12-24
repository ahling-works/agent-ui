import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './activity-line.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this step' },
  streaming: {
    title: 'This step is still being described',
    detail: 'Its wording settles once the work is named.',
  },
  empty: {
    title: 'Nothing is running',
    detail: 'No work is in progress right now.',
    action: 'Ask for something',
  },
  error: {
    title: 'Could not show this step',
    detail: 'It arrived without anything naming the activity.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while this step was running',
    detail: 'Its outcome is unknown until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Activity' },
} as const satisfies SurfaceStateCopy;

/** Where the one piece of work this line describes has got to. */
export const ACTIVITY_PHASES = ['working', 'succeeded', 'failed'] as const;

export type ActivityPhase = (typeof ACTIVITY_PHASES)[number];

export const ACTIVITY_TEXT_LIMIT = 240;
export const ACTIVITY_DETAIL_LIMIT = 120;

function isBoundedNonBlank(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= limit;
}

function boundedDetail(value: unknown): string {
  return isBoundedNonBlank(value, ACTIVITY_DETAIL_LIMIT) ? value : '';
}

/**
 * The mark, per phase. `working` is empty because its mark is a drawn dot that
 * pulses; the other two are characters, so the three phases differ by SHAPE
 * and not only by colour.
 */
const PHASE_GLYPH: Record<ActivityPhase, string> = {
  working: '',
  succeeded: '✓',
  failed: '✕',
};

/**
 * What the phase says out loud. A glyph is punctuation to a screen reader and
 * a colour is nothing at all, so the phase is also plain text.
 */
const PHASE_SPOKEN: Record<ActivityPhase, string> = {
  working: 'Working',
  succeeded: 'Done',
  failed: 'Did not finish',
};

/**
 * One line saying what the assistant is doing right now — "Reading your intake
 * folder…".
 *
 * Deliberately NOT `aui-tool-call-card`. That card is the right surface for
 * a tool call a person may want to inspect, expand, or judge; it is far too
 * much furniture for the two seconds between a question and its answer, where
 * the only honest thing to show is that something is happening and what it is.
 * A card there pushes the answer off screen to say less.
 *
 * Display-only by design: it emits nothing and offers nothing to press. A line
 * that reports progress has no decision in it, and a control here would be a
 * consent gate hiding in a status message — those belong in
 * `aui-action-card`, projected from the host's light DOM (this repo's issue
 * #18).
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-activity-line')
export class ActivityLine extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is being done, in a person's words: "Reading your intake folder…". */
  @property({ type: String }) accessor activity = '';

  /** Where the work has got to: working, succeeded, or failed. */
  @property({ type: String }) accessor phase: ActivityPhase = 'working';

  /** A short qualifier after the activity, e.g. "12 files" or "Northwind". */
  @property({ type: String }) accessor detail = '';

  /** The phase actually rendered, after the unrecognised-value fallback. */
  private get phaseKind(): ActivityPhase {
    return ACTIVITY_PHASES.includes(this.phase) ? this.phase : 'working';
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !isBoundedNonBlank(this.activity, ACTIVITY_TEXT_LIMIT)
      ? 'error'
      : kind;
  }

  /**
   * One bar, the line's own size: `reservesReadyBox` lays it over the real
   * line, so it never has to state a height of its own the way the old
   * standalone block under the line did.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * The two arrival states keep the line's box (the reserved-size contract,
   * `docs/components/states.md`): the line is the spacer under `loading` —
   * hidden and inert, since nothing has been said yet to keep — and stays on
   * screen, live, under `streaming`, because what it says is the last true
   * thing known and it is the only thing on screen. `offline` keeps it the
   * same way, through `keepsContentWhenOffline` below, with the stale marker
   * in the block beneath it so the line is never mistaken for current.
   *
   * `role="status"` on the line itself, mounted in every phase: a live region
   * announces only what changes AFTER it is in the DOM, so a node that
   * appears already holding "Done" is silent. This one is present from the
   * first render and its text changes underneath it — independent of the
   * base class's own state-transition channels, which announce a DIFFERENT
   * fact (that `state` changed, not that `phase` did).
   */
  protected override renderReady(): TemplateResult {
    const phase = this.phaseKind;
    const detail = boundedDetail(this.detail);
    const spoken = formatMessage(
      getLocaleContext(this),
      `activityLine.phase.${phase}`,
      PHASE_SPOKEN[phase],
    );

    return html`
      <div class="root" part="root" data-phase=${phase} role="status" aria-atomic="true">
        <span class="mark" part="mark" aria-hidden="true">${PHASE_GLYPH[phase]}</span>
        <span class="spoken">${spoken}</span>
        <span class="activity" part="activity" dir="auto">
          ${isBoundedNonBlank(this.activity, ACTIVITY_TEXT_LIMIT) ? this.activity : ''}
        </span>
        <span class="detail" part="detail" dir="auto" ?hidden=${!detail}>${detail}</span>
      </div>
    `;
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }
}

export const ActivityLineEntry = defineComponent({
  name: 'ActivityLine',
  tagName: 'aui-activity-line',
  description:
    'Say what you are doing right now, in one line, while a person waits — "Reading your ' +
    'intake folder". Use it for the moment between a question and its answer, and prefer it ' +
    'over a ToolCallCard whenever there is nothing to inspect or decide: the card is chrome ' +
    'the wait does not need. Set phase to "succeeded" or "failed" once the step lands, ' +
    'rather than removing the line. It is display-only and emits nothing.',
  props: z.object({
    activity: limitedText()
      .trim()
      .min(1)
      .max(ACTIVITY_TEXT_LIMIT)
      .describe(
        `What is being done, in a person's words, e.g. "Reading your intake folder". Maximum ${ACTIVITY_TEXT_LIMIT} characters.`,
      ),
    phase: z
      .enum(ACTIVITY_PHASES)
      .describe('Where the work has got to: working, succeeded, or failed.'),
    detail: limitedText()
      .trim()
      .max(ACTIVITY_DETAIL_LIMIT)
      .optional()
      .describe(
        `A short qualifier after the activity, e.g. "12 files" or the account name. Maximum ${ACTIVITY_DETAIL_LIMIT} characters.`,
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the activity can be named.'),
  }),
  elementProperties: [
    { name: 'activity', kind: 'string' },
    { name: 'phase', kind: 'string' },
    { name: 'detail', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'mark', 'activity', 'detail', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      activity: 'Reading your intake folder',
      phase: 'working',
      detail: '12 documents',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-activity-line
      activity=${String(props.activity ?? '')}
      phase=${String(props.phase ?? 'working')}
      detail=${String(props.detail ?? '')}
      state=${String(props.state ?? 'ready')}
    ></aui-activity-line>
  `,
});

registerComponent(ActivityLineEntry);
