import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './unread-dot.css?inline';

const STATE_COPY = {
  loading: { title: 'Counting what is unread' },
  streaming: {
    title: 'The count is still arriving',
    detail: 'It may go up before it settles.',
  },
  empty: {
    title: 'Nothing is unread here',
    detail: 'Everything on this has been seen.',
    action: 'Show everything',
  },
  error: {
    title: 'Could not show this mark',
    detail: 'It arrived with nothing to say, so only a coloured dot would be left.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this count was refreshed',
    detail: 'It may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Unread' },
} as const satisfies SurfaceStateCopy;

/** The largest number drawn before the mark abbreviates. */
const MAX_DRAWN_COUNT = 9;
const MAX_LABEL_LENGTH = 160;

function boundedLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim();
  return label !== '' && label.length <= MAX_LABEL_LENGTH ? label : null;
}

function isValidCount(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= Number.MAX_SAFE_INTEGER)
  );
}

/**
 * The small mark that says something here has not been seen.
 *
 * ### It is never colour alone
 *
 * `label` is required and an empty one resolves to the error state, because
 * this component's whole failure mode is being a coloured dot and nothing
 * else: invisible to anyone with a colour vision deficiency, absent from a
 * greyscale print, and silent to a screen reader — WCAG 1.4.1 in the one place
 * an indicator reliably breaks it. So the mark carries `role="img"` and the
 * label is its accessible name, in EVERY form. A bare dot with no number says
 * "3 unread" out loud exactly as loudly as a dot with a 3 in it.
 *
 * The number is decoration, not the message. It is the label that has to be
 * true: over nine the mark draws "9+" because two digits is all that fits, and
 * the label is the caller's to write — "12 unread", not "9+ unread". Nothing
 * here rewrites it.
 *
 * ### It is positioned out of flow, on purpose
 *
 * The mark sits over the top inline-end corner of whatever it marks, which
 * the consumer makes `position: relative`. Laid out in flow it would widen its
 * row the moment a message arrived, and every row after it would shift while
 * someone was reading. State is encoded on this one glyph; the row it belongs
 * to never moves.
 *
 * ### Why one component rather than three
 *
 * Measured 2026-08-18: three of the 37 Chakra Pro sidebar blocks torn down for
 * this catalog need exactly this mark, and WagonWorks' own
 * `Desktop/Home/HomeSidebar.razor` and `SidebarRail.razor` hand-roll it —
 * both as a bare coloured dot with no accessible name at all.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-unread-dot')
export class UnreadDot extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /**
   * What the mark means, in words, e.g. "3 unread".
   *
   * It is the accessible name and the only thing that survives greyscale, so
   * it is required in every form — including the bare dot, which has nothing
   * else at all.
   */
  @property({ type: String }) accessor label = '';

  /** How many, drawn inside the mark. `null` draws a bare dot instead. */
  @property({ type: Number }) accessor count: number | null = null;

  /**
   * A mark with no words is colour used as the only signal.
   *
   * Rendering an unlabelled dot would ship exactly the accessibility defect
   * this component exists to prevent, so an empty label resolves to the error
   * state, which says in words what is missing — the same rule `aui-badge`
   * applies to an unlabelled pill.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && (boundedLabel(this.label) === null || !isValidCount(this.count))
      ? 'error'
      : kind;
  }

  /**
   * One capsule the size of the mark itself, whether bare or numbered.
   *
   * It was a fixed-size `.sk-circle`, because `:host` is `position: absolute`
   * with no declared width and a percentage-width `.sk-line` had no definite
   * containing block to resolve against. Under `reservesReadyBox` it does:
   * the silhouette fills a state block pinned `inset: 0` over the real mark,
   * so the line is exactly the mark's 16px box -- or its 8px bare dot -- and
   * a 32px circle would have been twice the size of the thing it stands in
   * for. `unread-dot.css` rounds it into the same capsule.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * The mark is out of flow so that appearing costs its row nothing; a state
   * block ten times its size in its place would cost the corner it sits on.
   * The arrival states keep the mark's own box (`docs/components/states.md`,
   * "Reserved size"); the host is its own containing block already.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * The same rule its own offline copy already states in words: a stale
   * count with a clear warning beside it is more honest than a mark that
   * vanishes the moment the connection drops.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** The number as it is drawn, or `null` when the mark is a bare dot. */
  private get countText(): string | null {
    const count = this.count;
    if (!isValidCount(count) || count === null) return null;
    return count > MAX_DRAWN_COUNT ? `${MAX_DRAWN_COUNT}+` : String(count);
  }

  protected override renderReady(): TemplateResult {
    const countText = this.countText;
    const label = boundedLabel(this.label)!;

    // `role="img"` rather than `role="status"`. A live region would announce
    // itself every time a list re-counted, and a sidebar that interrupts on
    // every arrival is the opposite of what an unread mark is for. This is a
    // named thing a reader finds when they get to it.
    //
    // The role also makes the digits presentational, so nobody hears "3" and
    // then "3 unread" — the label is the single reading of this mark.
    return html`
      <span
        class="root"
        part="root"
        role="img"
        aria-label=${label}
        dir="auto"
        ?data-bare=${countText === null}
        >${countText === null
          ? nothing
          : html`<span class="count" aria-hidden="true" dir="ltr">${countText}</span>`}</span
      >
    `;
  }
}

export const UnreadDotEntry = defineComponent({
  name: 'UnreadDot',
  tagName: 'aui-unread-dot',
  description:
    'Mark that something here has not been seen yet. Always write the label as the whole ' +
    'meaning in words — "3 unread", "unread messages" — because that is what a screen reader ' +
    'says and what survives a greyscale print; the coloured mark alone says nothing. Pass ' +
    'count to draw the number inside it, or leave it out for a bare dot, which is a complete ' +
    'appearance rather than a degraded one. Over nine it draws "9+", so keep the true number ' +
    'in the label. It sits over the top corner of whatever it marks, which must be ' +
    'position: relative; it never takes up room of its own.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe(
        'What the mark means in words, e.g. "3 unread". It is the accessible name, and the ' +
          'only part of the mark that is not visual.',
      ),
    count: wholeNumber()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional()
      .describe(
        'How many, drawn inside the mark. Omit it for a bare dot. Over nine draws "9+", so ' +
          'the label should still carry the real number.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the mark can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'count', kind: 'number' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      count: 3,
      label: '3 unread',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-unread-dot
      label=${String(props.label ?? '')}
      state=${String(props.state ?? 'ready')}
      .count=${typeof props.count === 'number' ? props.count : null}
    ></aui-unread-dot>
  `,
});

registerComponent(UnreadDotEntry);
