import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './badge.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this label' },
  streaming: {
    title: 'This label is still arriving',
    detail: 'Its wording is not settled yet.',
  },
  empty: {
    title: 'No label to show',
    detail: 'Nothing here has a status worth naming.',
    action: 'Ask for the current status',
  },
  error: {
    title: 'Could not show this label',
    detail: 'It arrived with no words in it, so only a colour would be left.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this label was refreshed',
    detail: 'It may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Label' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_LENGTH = 160;
const BADGE_TONES = ['neutral', 'info', 'success', 'warning', 'danger'] as const;
const BADGE_VARIANTS = ['solid', 'subtle', 'outline'] as const;

function boundedLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim();
  return label !== '' && label.length <= MAX_LABEL_LENGTH ? label : null;
}

/**
 * One short word or phrase that classifies the thing beside it.
 *
 * ### Colour is never the signal
 *
 * `label` is required and an empty one resolves to the error state rather
 * than rendering as a bare coloured pill. That is not defensiveness about
 * model-generated props alone: a badge whose only difference from its
 * neighbour is hue is invisible to anyone with a colour vision deficiency,
 * unreadable in a greyscale print, and silent to a screen reader — WCAG 1.4.1
 * in the one place a component library reliably breaks it. The words carry
 * the meaning; `tone` only reinforces what the words already said.
 *
 * ### Why one component rather than fourteen
 *
 * Measured 2026-08-18 in `wagonworks-installer`: 14 stylesheets each carrying
 * their own pill rules. `AuiChip.razor` already existed and was used almost
 * nowhere, because it offered one appearance and every one of those files
 * needed a different weight or colour. Both axes are attribute recipes here —
 * `:host([variant='...'])` for weight, `data-palette` for colour — so the one
 * component covers all fourteen.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1).
 */
@customElement('aui-badge')
export class Badge extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The word or short phrase this badge carries. It IS the signal. */
  @property({ type: String }) accessor label = '';

  /** Which colour role reinforces the label. */
  @property({ type: String, reflect: true }) accessor tone:
    | 'neutral'
    | 'info'
    | 'success'
    | 'warning'
    | 'danger' = 'neutral';

  /** How much weight the badge carries against the surface around it. */
  @property({ type: String, reflect: true }) accessor variant: 'solid' | 'subtle' | 'outline' =
    'subtle';

  /**
   * A badge with no words is colour used as the only signal.
   *
   * Rendering an unlabelled pill would ship exactly the accessibility defect
   * this component's shape exists to prevent, so an empty label resolves to
   * the error state, which says in words what is missing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const validRecipe = BADGE_TONES.includes(this.tone) && BADGE_VARIANTS.includes(this.variant);
    return kind === 'ready' && (boundedLabel(this.label) === null || !validRecipe) ? 'error' : kind;
  }

  override willUpdate(): void {
    // `data-palette` rather than one `:host([tone='...'])` rule per tone — the
    // same virtual-colour indirection Button uses, and for the same reason:
    // the stylesheet is authored once and never learns which palette it got.
    // `neutral` has no [data-palette] block in root.css by design; the neutral
    // values are the base rule and are what the roles fall back to.
    this.setAttribute('data-palette', BADGE_TONES.includes(this.tone) ? this.tone : 'neutral');
  }

  /** One pill-shaped line, the width the label will occupy. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A badge sits in a row of its siblings, and a row that grows 37px the
   * moment one badge starts loading drags everything below it. The arrival
   * states keep the pill's own box (`docs/components/states.md`, "Reserved
   * size"); `renderReady` draws an empty pill from a blank label.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * A stale badge is still a fact worth reading — "Overdue", with a warning
   * that it may have changed, beats a blank pill where a label just was.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const label = boundedLabel(this.label)!;
    return html`
      <span class="root" part="root">
        <span class="label" part="label" dir="auto">${label}</span>
      </span>
    `;
  }
}

export const BadgeEntry = defineComponent({
  name: 'Badge',
  tagName: 'aui-badge',
  description:
    'Classify the thing beside it with one short word — a status, a count, a category. Put ' +
    'the meaning in the label, never in the colour alone: "Overdue" in a danger tone, not a ' +
    'red dot. Use variant for weight ("solid" when the badge is the loudest thing on the row, ' +
    '"subtle" by default, "outline" on a surface that already has a fill). It is a label, not ' +
    'a control — nothing here can be pressed; use a Button for that.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe('The word or short phrase this badge carries, e.g. "Overdue". It is the signal.'),
    tone: z
      .enum(BADGE_TONES)
      .optional()
      .describe(
        'Which colour role reinforces the label. It must never be the only difference between ' +
          'two badges. Defaults to "neutral".',
      ),
    variant: z
      .enum(BADGE_VARIANTS)
      .optional()
      .describe('How much weight the badge carries: "solid", "subtle" or "outline". Defaults to "subtle".'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the label can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'tone', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Overdue',
      tone: 'warning',
      variant: 'subtle',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-badge
      label=${String(props.label ?? '')}
      tone=${String(props.tone ?? 'neutral')}
      variant=${String(props.variant ?? 'subtle')}
      state=${String(props.state ?? 'ready')}
    ></aui-badge>
  `,
});

registerComponent(BadgeEntry);
