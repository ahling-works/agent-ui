import { css, html, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { styleMap } from 'lit/directives/style-map.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText, wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { RadioChoiceController } from '../../controllers/radio-choice-controller.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import styles from './option-cards.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading the options' },
  streaming: { title: 'The options are still arriving', detail: 'Wait for the full set before choosing.' },
  empty: {
    title: 'No options to compare',
    detail: 'This choice arrived with nothing to pick from.',
    action: 'Ask for the options again',
  },
  error: {
    title: 'Could not show these options',
    detail: 'Each one needs its own value, a label and a preview this view accepts.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last known choice',
    detail: 'The connection dropped, so it cannot be changed here yet.',
    action: 'Reconnect',
  },
  ready: { title: 'Options' },
} as const satisfies SurfaceStateCopy;

export const OPTION_CARDS_LIMITS = Object.freeze({
  label: 160,
  value: 128,
  optionLabel: 80,
  description: 240,
  meta: 60,
  imageUrl: 2_048,
  swatches: 5,
  maxOptions: 12,
});

const LIMITS = OPTION_CARDS_LIMITS;

export const OPTION_CARD_ARRANGEMENTS = ['single', 'sidebar-start', 'sidebar-end', 'columns', 'rows', 'grid'] as const;
export type OptionCardArrangement = (typeof OPTION_CARD_ARRANGEMENTS)[number];

/** How many blocks each sketch is made of. The stylesheet places them. */
const BLOCKS: Record<OptionCardArrangement, number> = {
  single: 1,
  'sidebar-start': 2,
  'sidebar-end': 2,
  columns: 3,
  rows: 3,
  grid: 4,
};

const RELATIVE_IMAGE_BASE = new URL('https://aui.invalid/');

/**
 * The sources Avatar accepts: a relative same-origin address renders directly,
 * and a credential-free HTTPS address waits for the host to approve it.
 */
function imageSource(raw: string): { url: string; remote: boolean } | undefined {
  const url = raw.trim();
  if (url === '') return undefined;
  const remote = /^[a-z][a-z\d+.-]*:/iu.test(url);
  try {
    const parsed = new URL(url, RELATIVE_IMAGE_BASE);
    if (parsed.username || parsed.password) return undefined;
    if (remote) return parsed.protocol === 'https:' ? { url, remote } : undefined;
    return parsed.origin === RELATIVE_IMAGE_BASE.origin ? { url, remote } : undefined;
  } catch {
    return undefined;
  }
}

const channel = () => wholeNumber().min(0).max(255);
const colorSchema = z.object({ red: channel(), green: channel(), blue: channel() }).strict();

const previewSchema = z.union([
  z
    .object({
      kind: z.literal('swatch'),
      colors: z.array(colorSchema).min(1).max(LIMITS.swatches).describe('One to five colours, each as red, green and blue from 0 to 255.'),
    })
    .strict(),
  z
    .object({
      kind: z.literal('layout'),
      arrangement: z.enum(OPTION_CARD_ARRANGEMENTS).describe('The page arrangement to sketch.'),
    })
    .strict(),
  z
    .object({
      kind: z.literal('image'),
      url: limitedText()
        .trim()
        .min(1)
        .max(LIMITS.imageUrl)
        .describe('A relative same-origin path, or a credential-free HTTPS address the host approves.'),
    })
    .strict(),
]);

/** A small typed picture of one option. Never markup, CSS or a colour string. */
export type OptionCardPreview = z.infer<typeof previewSchema>;

const optionSchema = z.object({
  value: limitedText().trim().min(1).max(LIMITS.value).describe('The value reported when this card is chosen. Unique in the set.'),
  label: limitedText().trim().min(1).max(LIMITS.optionLabel).describe('The name of this option.'),
  description: limitedText().max(LIMITS.description).optional().describe('What choosing it means, in a sentence.'),
  meta: limitedText().max(LIMITS.meta).optional().describe('One short fact to compare across cards, such as a price or "Current plan".'),
  preview: previewSchema
    .optional()
    .describe('A small picture: colour swatches, a sketched page arrangement or an image. It is decoration, so say anything that matters in label or description.'),
  disabled: z.boolean().optional().describe('Whether this card cannot be chosen right now. Say why in description.'),
});

/** One card in the set. */
export type OptionCard = z.infer<typeof optionSchema>;

/** What a request carries: the value the person asked for. */
export type OptionCardsSelectionDetail = { readonly value: string };

/** The host's answer to a remote preview address. Not approving leaves it undrawn and unfetched. */
export type OptionCardsImageUrlRequest = Readonly<{ url: string; approve(): void }>;

const propsSchema = z.object({
  label: limitedText().trim().min(1).max(LIMITS.label).describe('What is being chosen, such as "Theme". Read as the accessible name of the group and not drawn.'),
  options: z
    .array(optionSchema)
    .max(LIMITS.maxOptions)
    .superRefine((options, context) => {
      if (new Set(options.map((option) => option.value)).size !== options.length) {
        context.addIssue({ code: 'custom', message: 'Option values must be unique.' });
      }
    })
    .describe('Two to twelve cards in reading order. Values must be unique. Give every card the same kind of preview.'),
  value: limitedText().max(LIMITS.value).describe('The chosen value, set by the host. Empty when nothing is chosen.'),
  disabled: z.boolean().optional().describe('Whether the whole set is unavailable while its choice stays readable. Defaults to false.'),
  state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']).describe('Which designed state to render. Use "ready" once the options can be shown.'),
});

const cssColor = ({ red, green, blue }: z.infer<typeof colorSchema>) =>
  `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`;

/**
 * One value chosen from a set of cards that each show what they would do.
 *
 * The value belongs to the host: a press reports what was asked for, and the
 * chosen card changes only when `value` does.
 */
@customElement('aui-option-cards')
export class OptionCards extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What is being chosen. The accessible name of the group. */
  @property({ type: String }) accessor label = '';
  @property({ type: Array }) accessor options: readonly OptionCard[] = [];
  /** The chosen value. Only the host changes it. */
  @property({ type: String }) accessor value = '';
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Remote addresses already asked about, and the answer. Each is asked once. */
  private answers = new Map<string, boolean>();
  @state() private accessor failed: ReadonlySet<string> = new Set();

  private readonly choice = new RadioChoiceController(this, {
    choices: () => this.drawnOptions,
    value: () => this.value,
    interactive: () => this.stateKind === 'ready' && !this.disabled,
    request: (value) =>
      this.dispatchEvent(
        new CustomEvent<OptionCardsSelectionDetail>('aui-option-cards-selection-requested', {
          detail: { value },
          bubbles: true,
          composed: true,
        }),
      ),
  });

  /** Checked once per update, because every card's render reads the state. */
  private valid = false;

  private get imageUrls(): string[] {
    return this.options.flatMap(({ preview }) => (preview?.kind === 'image' ? [preview.url] : []));
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready' && supplied !== 'streaming' && supplied !== 'offline') return supplied;
    if (supplied === 'ready' && Array.isArray(this.options) && this.options.length === 0) return 'empty';
    return this.valid ? supplied : 'error';
  }

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /** Under `loading` the set is drawn before its options are known to be good. */
  private get drawnOptions(): readonly OptionCard[] {
    return this.valid ? this.options : [];
  }

  /** Focus the chosen card, or the first one that can be chosen. */
  override focus(options?: FocusOptions): void {
    this.choice.focus(options);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    const { label, options, value } = this;
    this.valid =
      propsSchema.safeParse({ label, options, value, state: 'ready' }).success &&
      this.imageUrls.every((url) => imageSource(url) !== undefined);
    if (changed.has('options') || changed.has('label') || changed.has('value')) this.askAboutImages();
  }

  /** An answer counts only while the request is being dispatched, and only for the address it named. */
  private askAboutImages(): void {
    if (!this.valid) return;
    const urls = new Set(this.imageUrls);
    this.answers = new Map([...this.answers].filter(([url]) => urls.has(url)));
    this.failed = new Set([...this.failed].filter((url) => urls.has(url)));
    for (const url of urls) {
      if (this.answers.has(url)) continue;
      const source = imageSource(url);
      let open = source?.remote === true;
      this.answers.set(url, source?.remote === false);
      if (!open) continue;
      const detail: OptionCardsImageUrlRequest = Object.freeze({
        url: source!.url,
        approve: () => {
          if (open) this.answers.set(url, true);
        },
      });
      this.dispatchEvent(
        new CustomEvent<OptionCardsImageUrlRequest>('aui-option-cards-image-url-requested', { detail, bubbles: true, composed: true }),
      );
      open = false;
    }
  }

  private renderPicture(preview: OptionCardPreview): TemplateResult {
    if (preview.kind === 'swatch') {
      return html`${preview.colors.map((color) => html`<span class="color" style=${styleMap({ backgroundColor: cssColor(color) })}></span>`)}`;
    }
    if (preview.kind === 'layout') {
      return html`${Array.from({ length: BLOCKS[preview.arrangement] }, () => html`<span class="block"></span>`)}`;
    }
    const { url } = preview;
    if (this.answers.get(url) !== true || this.failed.has(url)) return html`<span class="missing"></span>`;
    return html`<img
      src=${url.trim()}
      alt=""
      referrerpolicy="no-referrer"
      decoding="async"
      draggable="false"
      @error=${() => {
        this.failed = new Set([...this.failed, url]);
      }}
    />`;
  }

  private renderCard(option: OptionCard, index: number, tabStop: string | undefined): TemplateResult {
    const { preview } = option;
    const inert = this.disabled || option.disabled === true || this.stateKind !== 'ready';
    const described = [option.meta ? `meta-${index}` : '', option.description ? `description-${index}` : ''].filter(Boolean).join(' ');
    return html`<button
      class="card"
      part="card"
      type="button"
      role="radio"
      data-key=${option.value}
      aria-checked=${String(option.value === this.value)}
      aria-disabled=${inert ? 'true' : nothing}
      aria-labelledby=${`label-${index}`}
      aria-describedby=${described || nothing}
      tabindex=${option.value === tabStop ? 0 : -1}
      @click=${() => this.choice.choose(option)}
      @keydown=${this.choice.onKeyDown}
      @focus=${this.choice.onFocus}
      @blur=${this.choice.onBlur}
    >
      ${preview
        ? html`<span
            class="preview"
            part="preview"
            aria-hidden="true"
            data-kind=${preview.kind}
            data-arrangement=${preview.kind === 'layout' ? preview.arrangement : nothing}
            >${this.renderPicture(preview)}</span
          >`
        : nothing}
      <span class="heading">
        <span class="label" part="label" id=${`label-${index}`} dir="auto">${option.label}</span>
        <span class="mark" part="mark" aria-hidden="true"></span>
      </span>
      ${option.meta ? html`<span class="meta" part="meta" id=${`meta-${index}`} dir="auto">${option.meta}</span>` : nothing}
      ${option.description
        ? html`<span class="description" part="description" id=${`description-${index}`} dir="auto">${option.description}</span>`
        : nothing}
    </button>`;
  }

  protected override renderReady(): TemplateResult {
    const options = this.drawnOptions;
    const { tabStop } = this.choice;
    if (options.length === 0) return html`<div class="root" part="root"></div>`;
    return html`<div
      class="root"
      part="root"
      role="radiogroup"
      aria-label=${this.label}
      aria-disabled=${this.disabled || this.stateKind !== 'ready' ? 'true' : nothing}
    >
      ${repeat(options, (option) => option.value, (option, index) => this.renderCard(option, index, tabStop))}
    </div>`;
  }

  /** Cards side by side. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }
}

export const OptionCardsEntry = defineComponent({
  name: 'OptionCards',
  tagName: 'aui-option-cards',
  description:
    'Let a person choose one option from cards shown side by side, each with a small preview of what it does, ' +
    'such as a theme, a page layout or a plan. A preview is typed data: one to five colours, a named page ' +
    'arrangement to sketch, or an image. Use the same kind on every card so they can be compared. The cards ' +
    'report what was asked for and change only when the host sets value. Choosing a plan here is a ' +
    'preference; paying for it or agreeing to it belongs in an ActionCard.',
  whenToUse: 'Use it when seeing the options side by side helps a person choose more than reading their names does.',
  doNotUse:
    'Do not use it when words are enough (ChoiceRow for a quick question, RadioGroup for a form answer, ' +
    'SegmentedControl for one or two words each), or to pick several items (ItemSelector).',
  alternatives: ['RadioGroup', 'ChoiceRow', 'SegmentedControl', 'ItemSelector'],
  props: propsSchema,
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'options', kind: 'json' },
    { name: 'value', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SelectionRequested: {
      browserName: 'aui-option-cards-selection-requested',
      description: 'Report the value a person asked for. Nothing changes until the host sets value.',
      detail: z.object({ value: z.string().describe('The value of the card that was asked for.') }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'card', 'preview', 'label', 'mark', 'meta', 'description', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Page layout',
      options: [
        {
          value: 'focus',
          label: 'Focus',
          meta: 'Default',
          description: 'One wide column for reading and writing.',
          preview: { kind: 'layout', arrangement: 'single' },
        },
        {
          value: 'sidebar',
          label: 'Sidebar',
          meta: 'Best on wide screens',
          description: 'Your list stays beside the open item.',
          preview: { kind: 'layout', arrangement: 'sidebar-start' },
        },
        {
          value: 'board',
          label: 'Board',
          meta: 'Best for tracking',
          description: 'Work moves across three columns.',
          preview: { kind: 'layout', arrangement: 'columns' },
        },
      ],
      value: 'sidebar',
      disabled: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-option-cards
      label=${String(props.label ?? '')}
      .options=${(props.options as OptionCard[]) ?? []}
      value=${String(props.value ?? '')}
      ?disabled=${props.disabled === true}
      state=${String(props.state ?? 'ready')}
      @aui-option-cards-selection-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-option-cards>
  `,
});

registerComponent(OptionCardsEntry);
