import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './tag.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading these labels' },
  streaming: {
    title: 'These labels are still arriving',
    detail: 'More may appear before the list finishes.',
  },
  empty: {
    title: 'Nothing is labelled here yet',
    detail: 'This has not been filed under anything.',
    action: 'Add a label',
  },
  error: {
    title: 'Could not show this label',
    detail: 'It arrived with no words in it, so only an empty outline would be left.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before these labels were refreshed',
    detail: 'What this is filed under may have changed since.',
    action: 'Reconnect',
  },
  ready: { title: 'Label' },
} as const satisfies SurfaceStateCopy;

const MAX_LABEL_LENGTH = 160;
const TAG_VARIANTS = ['solid', 'subtle', 'outline'] as const;
const TAG_SIZES = ['sm', 'md'] as const;

function boundedLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim();
  return label !== '' && label.length <= MAX_LABEL_LENGTH ? label : null;
}

/**
 * One piece of static content that files the thing beside it: a skill, a
 * category, a topic, a keyword.
 *
 * ### It is deliberately not a Badge and not a StatusPill
 *
 * All three are small words in a small box, and that resemblance is exactly
 * why the difference has to be structural rather than a note in a document.
 * The distinction is what the word is ABOUT:
 *
 *  - `aui-status-pill` reports a STATE — Ready, Blocked, Scanning. It carries
 *    a tone AND a per-tone glyph, so the five states stay distinguishable with
 *    the colour removed. A state changes on its own; a person watches it.
 *  - `aui-badge` marks a status or a classification that has a TONE — an
 *    "Overdue" worth reading as a warning, a "Signed" worth reading as
 *    success.
 *  - `aui-tag` is CONTENT. "Excel", "Power BI", "Q3", "Onboarding". It is
 *    a fact about what something is filed under, it does not change while you
 *    look at it, and there is no such thing as a dangerous "Excel".
 *
 * That is enforced by shape, not by discipline. This element has **no `tone`
 * prop and no glyph**, and its stylesheet reads only the neutral surface, line
 * and text roles — never a `--aui-palette-*` role. So there is nothing for a
 * `[data-palette]` to re-point even if someone set one on the host, and a tag
 * cannot drift into a badge without that being a visible change to this file.
 * Its corner radius is the small step rather than the pill, which is the
 * fastest available tell in a screenshot that it is content and not a status.
 *
 * ### Weight and size are the only two axes
 *
 * `variant` says how much weight the tag carries against the surface behind it,
 * `size` fits it to the density around it. Neither says anything about the
 * meaning of the word, because a tag has no meaning to signal beyond the word
 * itself.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It is a label, not a control: nothing here can be pressed,
 * and a removable filter chip is a Button the host wraps around one of these.
 */
@customElement('aui-tag')
export class Tag extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The word or short phrase this tag files the thing under. It IS the tag. */
  @property({ type: String }) accessor label = '';

  /** How much weight the tag carries against the surface behind it. */
  @property({ type: String, reflect: true }) accessor variant: 'solid' | 'subtle' | 'outline' =
    'subtle';

  /** How large the tag is drawn, on the shared space ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' = 'md';

  /**
   * A tag with no words is an empty box beside something.
   *
   * Unlike Badge, an unlabelled tag is not a colour-as-only-signal defect —
   * a tag has no colour to mislead with. It is a simpler failure and just as
   * unshippable: an outlined rectangle that says nothing, which a reader
   * announces as nothing and a person reads as a rendering bug. The error
   * state at least says what is missing.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const validRecipe = TAG_VARIANTS.includes(this.variant) && TAG_SIZES.includes(this.size);
    return kind === 'ready' && (boundedLabel(this.label) === null || !validRecipe) ? 'error' : kind;
  }

  /** One pill-shaped line, the width the label will occupy. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A tag lives in a wrapping row of tags; one that grew while loading would
   * re-wrap the row. The arrival states keep the tag's own box
   * (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Content — a skill, a category — is unlikely to have changed while the
   * connection was down, so the last known tag with the stale marker beside
   * it is more honest than an empty outline.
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

export const TagEntry = defineComponent({
  name: 'Tag',
  tagName: 'aui-tag',
  description:
    'File the thing beside it under one static word — a skill, a category, a topic, a ' +
    'keyword. Use it for content that does not change while a person looks at it: "Excel", ' +
    '"Q3", "Onboarding". It has no tone and no glyph on purpose. If the word reports a ' +
    'state something is currently in, use a StatusPill; if it is a status worth reading as ' +
    'good, urgent or wrong, use a Badge. Tags are meant to be shown many at a time in a ' +
    'wrapping row, and they stay top-aligned so a row wrapping to three lines never drags ' +
    'the label beside it down. Use variant for weight and size for the density around it. ' +
    'It is a label, not a control — nothing here can be pressed; wrap one in a Button if ' +
    'the tag has to be removable.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe('The word or short phrase this tag files the thing under, e.g. "Power BI".'),
    variant: z
      .enum(TAG_VARIANTS)
      .optional()
      .describe(
        'How much weight the tag carries: "solid" on a plain surface, "subtle" by default, ' +
          '"outline" on a surface that already has a fill. Defaults to "subtle".',
      ),
    size: z
      .enum(TAG_SIZES)
      .optional()
      .describe(
        'How large the tag is drawn: "sm" for a dense row beside a value, "md" otherwise. ' +
          'Defaults to "md".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the label can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Power BI',
      variant: 'subtle',
      size: 'md',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-tag
      label=${String(props.label ?? '')}
      variant=${String(props.variant ?? 'subtle')}
      size=${String(props.size ?? 'md')}
      state=${String(props.state ?? 'ready')}
    ></aui-tag>
  `,
});

registerComponent(TagEntry);
