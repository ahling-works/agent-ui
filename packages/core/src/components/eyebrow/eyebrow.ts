import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './eyebrow.css?inline';

export const EYEBROW_VARIANTS = ['default', 'compact-accent'] as const;

export type EyebrowVariant = (typeof EYEBROW_VARIANTS)[number];

const MAX_TEXT_LENGTH = 160;

function boundedText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text !== '' && text.length <= MAX_TEXT_LENGTH ? text : null;
}

const STATE_COPY = {
  loading: { title: 'Loading this label' },
  streaming: {
    title: 'This label is still arriving',
    detail: 'The words may change before this settles.',
  },
  empty: {
    title: 'Nothing to label',
    detail: 'There are no words for this yet.',
    action: 'Add a label',
  },
  error: {
    title: 'Could not show this label',
    detail: 'It arrived with no words in it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this label loaded',
    detail: 'What it says may be out of date.',
    action: 'Reconnect',
  },
  ready: { title: 'Label' },
} as const satisfies SurfaceStateCopy;

/**
 * A small kicker naming what follows: the words above a heading or a
 * section that say what kind of thing is about to be shown.
 *
 * ### Why this exists
 *
 * Measured 2026-08-21 in `wagonworks-installer`: FIFTEEN files independently
 * hand-rolled this exact shape — a small uppercase, tracked-letterspacing
 * line above a heading — 37 times over. Two of them (`IntakePage.razor.css`,
 * `SettingsPage.razor.css`) carry byte-identical rule bodies, proving it is
 * the same author's copy-paste; three others (`DesktopShell.razor.css`,
 * `HomeBriefing.razor.css`, `TrailsPage.razor.css`) instead hardcode three
 * DIFFERENT weight/letter-spacing values where a shared token should have
 * been read once. That drift is exactly the failure mode a shared component
 * removes.
 *
 * ### Why the compact-accent variant is explicit
 *
 * Existing consumers already use two distinct ranks: the framework's quiet
 * caption treatment and a smaller, heavier, accent-coloured product kicker.
 * Replacing the latter with the former flattens the hierarchy, so the compact
 * recipe is opt-in while the original framework treatment remains the default.
 * The recipe reads only framework semantic tokens; hosts retain an existing
 * product contract by mapping their colour, eyebrow size, weight and tracking
 * tokens to those four `--aui-*` properties once at the application root.
 * Surrounding spacing remains host-owned.
 * A custom element also cannot literally BE a `<legend>` inside a `<fieldset>`
 * — browsers require the literal element — so those call sites keep their own
 * markup.
 */
@customElement('aui-eyebrow')
export class Eyebrow extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The eyebrow's words: what kind of thing follows. */
  @property({ type: String }) accessor text = '';

  /** Which visual rank to use. Omitted keeps the original quiet caption treatment. */
  @property({ type: String, reflect: true }) accessor variant: EyebrowVariant = 'default';

  /**
   * Words that claim "ready" with nothing in them are the error state, the
   * same rule `aui-list-row` applies to a blank title: an honest error a
   * person can read beats an empty, unlabelled line.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    const validVariant = EYEBROW_VARIANTS.includes(this.variant);
    return kind === 'ready' && (boundedText(this.text) === null || !validVariant) ? 'error' : kind;
  }

  /** One thin line, the shape of the kicker's own short row of text. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span>`;
  }

  /**
   * A kicker is a 10-17px line above a heading; a 66px state block in its
   * place moves the heading. The arrival states keep the line's own box
   * (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** A kicker naming what follows rarely changes; stale text beats a blank line. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    return html`<p class="root" part="root" dir="auto">${boundedText(this.text)}</p>`;
  }
}

export const EyebrowEntry = defineComponent({
  name: 'Eyebrow',
  tagName: 'aui-eyebrow',
  description:
    'A small kicker line naming what follows, placed above a heading or a section — "Selected file", ' +
    '"Subscription details". Give it text and it draws the original quiet caption treatment; choose ' +
    'variant "compact-accent" for the smaller, heavier, accent-coloured product hierarchy. Not a ' +
    'heading itself: pair it with a real heading immediately after for the section title.',
  props: z.object({
    text: limitedText()
      .trim()
      .min(1)
      .max(MAX_TEXT_LENGTH)
      .describe("The eyebrow's words: what kind of thing follows."),
    variant: z
      .enum(EYEBROW_VARIANTS)
      .optional()
      .describe(
        'Which visual rank to use. "default" preserves the original quiet caption treatment; ' +
          '"compact-accent" uses the compact, heavy, legible-accent kicker. Defaults to "default".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the text can be shown.'),
  }),
  elementProperties: [
    { name: 'text', kind: 'string' },
    { name: 'variant', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { text: 'Selected file', variant: 'compact-accent', state: 'ready' } },
  render: ({ props }) => html`
    <aui-eyebrow
      text=${String(props.text ?? '')}
      variant=${String(props.variant ?? 'default')}
      state=${String(props.state ?? 'ready')}
    ></aui-eyebrow>
  `,
});

registerComponent(EyebrowEntry);
