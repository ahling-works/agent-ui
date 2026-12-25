import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { html as staticHtml } from 'lit/static-html.js';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';
import type { SurfaceState } from '../../states.js';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, headingTag, type HeadingLevel } from '../../heading-level.js';
import styles from './page-header.css?inline';

export { HEADING_LEVELS, type HeadingLevel } from '../../heading-level.js';

const STATE_COPY = {
  loading: { title: 'Working out what this page is' },
  streaming: {
    title: 'This heading is still arriving',
    detail: 'What the page is called may change before it settles.',
  },
  empty: {
    title: 'Nothing here to head yet',
    detail: 'This surface holds nothing, so there is nothing to name at the top of it.',
    action: 'Open something',
  },
  error: {
    title: 'Could not show this page heading',
    detail: 'It arrived with no title, so the page would open with nothing naming it.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this heading was refreshed',
    detail: 'What it names may have been renamed or moved since.',
    action: 'Reconnect',
  },
  ready: { title: 'Page heading' },
} as const satisfies SurfaceStateCopy;

const MAX_TITLE_LENGTH = 512;
const MAX_EYEBROW_LENGTH = 160;
const MAX_BADGES = 8;
const MAX_BADGE_LENGTH = 64;
const MAX_META_FACTS = 12;
const MAX_META_LABEL_LENGTH = 64;
const MAX_META_VALUE_LENGTH = 256;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function boundedOptionalText(value: unknown, maxLength: number): string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength ? value : '';
}

/** One machine identifier on the meta row: what it is, and what it says. */
export type PageFact = {
  /** What this identifier is, in a person's words: "Branch", "Run". Optional. */
  readonly label?: string;
  /** The identifier itself, verbatim. Rendered monospace. */
  readonly value: string;
};

/**
 * The band that opens a page: what it is called, what qualifies it, the
 * identifiers behind it, and whatever acts on the whole of it.
 *
 * ### Why this is the first thing the catalog was missing
 *
 * Measured 2026-08-18 across 37 blocks of a commercial component library: 13
 * of them — every settings screen, every integrations list, every chart page —
 * open with exactly this band, and each had drawn it by hand. It is the single
 * most repeated unowned layout in that set, which is why it is a component
 * rather than a paragraph in a document.
 *
 * ### The heading level belongs to the host
 *
 * `headingLevel` names the tag, and nothing else — every level renders at the
 * same size and weight (`page-header.css`). That is deliberate: the level is a
 * statement about the document outline, and if it also changed the size, hosts
 * would pick the level that looked right rather than the one that is right,
 * and the outline would drift underneath a page that still looked correct.
 *
 * ### Badges here carry no tone, and cannot
 *
 * Not a simplification — a mechanical limit, stated so nobody adds the prop and
 * ships a promise the component cannot keep. The palette layer repoints its
 * eight roles from a `[data-palette]` attribute in the DOCUMENT tree; a node
 * inside this shadow root cannot claim its own palette, so a per-badge tone
 * would resolve to whatever palette the HOST was under and render every badge
 * identically. These badges are neutral qualifiers of the title — "Draft",
 * "Archived", "Read only". A status that genuinely needs a tone is a
 * `aui-badge` or a `aui-status-pill`, placed beside the thing it describes.
 *
 * ### The meta row is monospace on purpose
 *
 * The mono face is doing semantic work rather than decorative work: this row
 * holds machine identifiers — a repository, a branch, a run number, an id —
 * that a person may have to copy, compare character by character, or read back
 * to somebody. A proportional face collapses `l`, `1` and `I` into the same
 * shape, and two ids differing in one character look identical. The title
 * beside it stays in the display face, so the difference between the two rows
 * is itself the signal: names people chose, versus strings a machine minted.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It draws no card: a section is a header, a rule and rows,
 * and the page is already the card.
 */
@customElement('aui-page-header')
export class PageHeader extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The quiet line above the title: where this page sits, or what kind it is. */
  @property({ type: String }) accessor eyebrow = '';

  /**
   * What this page is called. The one required prop.
   *
   * Shadows `HTMLElement.prototype.title`, which is why the catalog renderer
   * binds it as a PROPERTY rather than an attribute: setting the `title`
   * attribute would also hand the browser a native tooltip covering the whole
   * header band, which nobody asked for.
   */
  @property({ type: String }) accessor title = '';

  /** Short neutral words that qualify the title, on the title's own baseline. */
  @property({ type: Array }) accessor badges: readonly string[] = [];

  /** The machine identifiers behind this page, rendered monospace. */
  @property({ type: Array }) accessor meta: readonly PageFact[] = [];

  /** Which heading tag the title is rendered as. The document outline is the host's. */
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel =
    DEFAULT_HEADING_LEVEL;

  /** Badges that are actually words. A blank one would draw an empty pill. */
  private get readableBadges(): readonly string[] {
    if (!Array.isArray(this.badges)) return [];
    return this.badges
      .slice(0, MAX_BADGES)
      .filter((badge): badge is string => isBoundedNonBlank(badge, MAX_BADGE_LENGTH));
  }

  /** Facts that actually say something. A label with no value names nothing. */
  private get readableMeta(): readonly PageFact[] {
    if (!Array.isArray(this.meta)) return [];
    return this.meta
      .slice(0, MAX_META_FACTS)
      .filter(
        (fact): fact is PageFact =>
          typeof fact === 'object' &&
          fact !== null &&
          isBoundedNonBlank((fact as Partial<PageFact>).value, MAX_META_VALUE_LENGTH),
      );
  }

  /**
   * A header with no title is a page that opens with nothing naming it.
   *
   * `error`, not `empty`: `empty` is the honest answer for a surface holding
   * nothing yet, and a host can ask for it deliberately. A title that was
   * supposed to arrive and did not is a different fact, and drawing the band
   * anyway would put a heading element with no accessible name into the
   * outline the host is relying on.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && !isBoundedNonBlank(this.title, MAX_TITLE_LENGTH) ? 'error' : kind;
  }

  /**
   * A stale heading beats a blank one: what the page is called rarely
   * changes between the moment the connection drops and the moment it comes
   * back, so the last title received stays on screen with the warning beside
   * it rather than being pulled out from under the page it names.
   */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  /**
   * A band that grows the moment its title starts loading drags the whole
   * page under it down the screen. The arrival states keep the band's own
   * box (`docs/components/states.md`, "Reserved size").
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * The meta row.
   *
   * The separator and the label are always in the tree and hidden when they
   * have nothing to say, rather than conditionally created. Two reasons, and
   * the second is not obvious:
   *
   *  1. The row keeps one shape, so a consumer styling `.fact` from outside
   *     through `::part(meta) .fact` is not looking at a different tree
   *     depending on whether a fact happened to carry a label.
   *  2. A nested Lit template must not BEGIN with a binding here. happy-dom —
   *     this repo's default test environment — drops the leading child-part
   *     marker comment when it parses such a template, which shifts every
   *     value in that template one position along: the separator lands inside
   *     the next element, the label lands inside the value, and the last value
   *     is dropped entirely. Verified 2026-08-18 against the same template
   *     under jsdom, which binds it correctly. The component would render fine
   *     in a browser and wrong in its own tests, which is the worst of both.
   *
   * The separator is `aria-hidden`, so the row reads as "Repo acme-widgets,
   * Branch main" rather than a bullet spoken between every fact — the defect
   * every hand-rolled breadcrumb ships with its slashes.
   */
  private renderMeta(): TemplateResult {
    const facts = this.readableMeta;
    return html`
      <div class="meta" part="meta" ?hidden=${facts.length === 0}>
        ${facts.map((fact, index) => {
          const label = boundedOptionalText(fact.label, MAX_META_LABEL_LENGTH);
          return html`<span class="fact">
              <span class="fact-separator" aria-hidden="true" ?hidden=${index === 0}
                >&middot;</span
              >
              <span class="fact-label" ?hidden=${label === ''} dir="auto">${label}</span>
              <span class="fact-value" dir="auto">${fact.value}</span>
            </span>`;
        })}
      </div>
    `;
  }

  protected override renderReady(): TemplateResult {
    const badges = this.readableBadges;
    const eyebrow = boundedOptionalText(this.eyebrow, MAX_EYEBROW_LENGTH);
    // `staticHtml`, because the heading TAG itself is what varies. Changing it
    // re-creates the element rather than mutating it, which is exactly right:
    // a heading that changed level in place would leave assistive technology
    // holding the level it was first told.
    const tag = headingTag(this.headingLevel);
    // `renderReady` also renders as the live spacer under `streaming`
    // (`reservesReadyBox`) with a title that has not arrived yet — the
    // `ready` state itself never reaches here blank, because `stateKind`
    // above routes a blank ready title to `error`. An empty heading is still
    // a heading as far as the accessibility tree is concerned: it would
    // enter a screen reader's headings list with no name to read out. The
    // "still arriving" announcement already lives on the state block beside
    // it, so the honest fix is to keep the blank heading out of that tree
    // rather than give it a second, duplicate name.
    const titleUnset = this.title.trim() === '';
    return staticHtml`
      <div class="root" part="root">
        <span class="eyebrow" part="eyebrow" ?hidden=${eyebrow === ''} dir="auto">${eyebrow}</span>
        <div class="band">
          <div class="headline">
            <${tag}
              class="title"
              part="title"
              dir="auto"
              aria-hidden=${titleUnset ? 'true' : nothing}
              >${this.title}</${tag}
            >
            <span class="badges" part="badges" ?hidden=${badges.length === 0}>
              ${badges.map((badge) => html`<span class="marker" dir="auto">${badge}</span>`)}
            </span>
          </div>
          <div class="actions" part="actions"><slot name="actions"></slot></div>
        </div>
        ${this.renderMeta()}
      </div>
    `;
  }
}

const badgeSchema = limitedText().trim().min(1).max(MAX_BADGE_LENGTH);

const metaFactSchema = z.object({
  label: limitedText()
    .trim()
    .max(MAX_META_LABEL_LENGTH)
    .optional()
    .describe('What this identifier is, in the words a person reads, e.g. "Branch".'),
  value: limitedText()
    .trim()
    .min(1)
    .max(MAX_META_VALUE_LENGTH)
    .describe('The identifier itself, verbatim, e.g. "main". Rendered monospace.'),
});

/** One entry of the `badges` prop. */
export type PageHeaderBadge = z.infer<typeof badgeSchema>;

/** One entry of the `meta` prop. */
export type PageHeaderMetaFact = z.infer<typeof metaFactSchema>;

export const PageHeaderEntry = defineComponent({
  name: 'PageHeader',
  tagName: 'aui-page-header',
  description:
    'Open a page or a section with one band: what it is called, what qualifies it, the ' +
    'identifiers behind it, and the controls that act on the whole of it. Give title the ' +
    'name a person would use. Put short neutral words in badges — "Draft", "Archived", ' +
    '"Read only" — they sit on the title\'s own baseline and carry no colour, so anything ' +
    'needing a tone belongs in a Badge or a StatusPill beside the thing it describes. Put ' +
    'machine identifiers in meta (repository, branch, run number, id); they are rendered ' +
    'monospace because people copy and compare them character by character. Put the ' +
    'page-level controls in the "actions" slot; they trail at the end of the same band. ' +
    'Choose headingLevel to fit the outline of the page you are already on — it changes the ' +
    'tag and never the size, and it defaults to h2 because whether this page already has an ' +
    'h1 is yours to know, not this component\'s. It draws no card; the page is the card.',
  props: z.object({
    eyebrow: limitedText()
      .trim()
      .max(MAX_EYEBROW_LENGTH)
      .optional()
      .describe(
        'The quiet line above the title — where this page sits, or what kind of page it is, ' +
          'e.g. "Settings". Leave it out when the title says enough on its own.',
      ),
    title: limitedText()
      .trim()
      .min(1)
      .max(MAX_TITLE_LENGTH)
      .describe('What this page is called, in the words a person reads, e.g. "Integrations".'),
    badges: z
      .array(badgeSchema)
      .max(MAX_BADGES)
      .optional()
      .describe(
        'Short neutral words qualifying the title, e.g. ["Draft"]. They sit inline with the ' +
          'title, on its baseline. They carry no colour and no status meaning — a state ' +
          'worth a tone is a StatusPill, and a marker worth a tone is a Badge.',
      ),
    meta: z
      .array(metaFactSchema)
      .max(MAX_META_FACTS)
      .optional()
      .describe(
        'The machine identifiers behind this page — repository, branch, run number, id. ' +
          'Rendered monospace because a person may have to copy one or compare it character ' +
          'by character. Words a person chose belong in the title or the eyebrow instead.',
      ),
    headingLevel: z
      .enum(HEADING_LEVELS)
      .optional()
      .describe(
        'Which heading tag the title is rendered as: "h1" through "h6". It sets the document ' +
          'outline only — every level renders at the same size. Defaults to "h2"; use "h1" ' +
          'only when you know this page has no other one.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the title can be shown.'),
  }),
  elementProperties: [
    { name: 'eyebrow', kind: 'string' },
    { name: 'title', kind: 'string' },
    { name: 'badges', kind: 'json' },
    { name: 'meta', kind: 'json' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'eyebrow', 'title', 'badges', 'meta', 'actions', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      eyebrow: 'Settings',
      title: 'Integrations',
      badges: ['Draft'],
      meta: [
        { label: 'Repo', value: 'acme-widgets' },
        { label: 'Branch', value: 'main' },
        { value: 'run-4821' },
      ],
      headingLevel: 'h2',
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-page-header
      eyebrow=${String(props.eyebrow ?? '')}
      .title=${String(props.title ?? '')}
      .badges=${(props.badges as string[]) ?? []}
      .meta=${(props.meta as PageFact[]) ?? []}
      heading-level=${String(props.headingLevel ?? 'h2')}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-page-header>
  `,
});

registerComponent(PageHeaderEntry);
