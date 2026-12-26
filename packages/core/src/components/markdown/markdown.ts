import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '@ahling_dev/agent-ui-core/surface-element';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { DEFAULT_HEADING_LEVEL, HEADING_LEVELS, type HeadingLevel } from '../../heading-level.js';
import { formatMessage, getLocaleContext, type LocaleContext } from '../../localization.js';
import {
  MARKDOWN_TEXT_LIMIT,
  inlinePlainText,
  markdownPlainText,
  parseMarkdown,
  safeLinkTarget,
  type MarkdownAlign,
  type MarkdownBlock,
  type MarkdownInline,
  type MarkdownListItem,
} from './markdown-parser.js';
import styles from './markdown.css?inline';

export { MARKDOWN_TEXT_LIMIT } from './markdown-parser.js';

const STATE_COPY = {
  loading: { title: 'Preparing this content' },
  streaming: { title: 'Content in progress', detail: 'New text appears as it is received.' },
  empty: { title: 'Nothing written here yet', detail: 'There is no text to read.', action: 'Add content' },
  error: {
    title: 'Could not show this content',
    detail: 'It is not text, or it is longer than this view can render.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the content received so far',
    detail: 'The connection dropped, so it may be incomplete.',
    action: 'Reconnect',
  },
  ready: { title: 'Content' },
} as const satisfies SurfaceStateCopy;

const ANNOUNCEMENT_LIMIT = 120;

function endsAtNaturalBoundary(value: string): boolean {
  return /[.!?:]\s*$/.test(value) || value.endsWith('\n');
}

function commonPrefixLength(left: string, right: string): number {
  const limit = Math.min(left.length, right.length);
  let index = 0;
  while (index < limit && left.charCodeAt(index) === right.charCodeAt(index)) index += 1;
  return index;
}

function alignClass(align: MarkdownAlign): string | typeof nothing {
  return align === null ? nothing : `align-${align}`;
}

/**
 * Host-supplied Markdown, drawn as formatted content.
 *
 * ### Why this is safe to hand a model's output
 *
 * The source is parsed into a small tree (`markdown-parser.ts`) and every node
 * of that tree is drawn by a template written in this file. No string from the
 * source is ever parsed as HTML, so a tag in the source has nothing to become:
 * `<script>` is seven characters of text. The element names in the output are
 * exactly the ones spelled out below.
 *
 * ### Links and images
 *
 * A link is an anchor only when its target is an absolute `http:`, `https:` or
 * `mailto:` URL without credentials; any other target leaves just its words.
 * An anchor opens outside the surface, says so to a screen reader, and sends
 * no referrer. An image is never fetched, because fetching is a request this
 * surface would be making on the host's behalf to an address the content
 * chose: it is drawn as a link carrying its alt text, and the host decides
 * whether to load it.
 *
 * ### Streaming
 *
 * The host passes the whole text received so far. It is re-parsed on each
 * change, which is linear, and a construct that is still open reads as what it
 * will be: an unclosed fence is code so far. Narration follows StreamingText:
 * what was there at mount is context and is not announced, appended words wait
 * for a sentence boundary or a bounded chunk, and the end of the stream is
 * announced once. The words narrated are the rendered words, not the syntax.
 */
@customElement('aui-markdown')
export class Markdown extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The complete Markdown source received so far. */
  @property({ type: String }) accessor text = '';

  /** The heading level a `#` heading is drawn at; deeper headings follow it. */
  @property({ type: String, attribute: 'heading-level' }) accessor headingLevel: HeadingLevel =
    DEFAULT_HEADING_LEVEL;

  @state() private accessor announcement = '';

  #blocks: readonly MarkdownBlock[] = [];
  #parsedText: unknown = undefined;
  /** The rendered words of the current text, without its syntax. */
  #words = '';
  /** The rendered words a reader already has: there at mount, or announced. */
  #spoken = '';
  #previousText = '';
  #previousKind: SurfaceState = 'ready';
  #hasRenderedOnce = false;

  /** Whether `text` is something this element can parse at all. */
  get #parseable(): boolean {
    return typeof this.text === 'string' && this.text.length <= MARKDOWN_TEXT_LIMIT;
  }

  get #hasContent(): boolean {
    return this.#parseable && /\S/.test(this.text);
  }

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!this.#parseable) return 'error';
    return supplied === 'ready' && !this.#hasContent ? 'empty' : supplied;
  }

  /** With text on screen, arriving keeps it and lays the notice over it. */
  protected override get reservesReadyBox(): boolean {
    return this.#hasContent;
  }

  protected override get keepsContentWhenOffline(): boolean {
    return this.#hasContent;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.#hasRenderedOnce) this.#resetNarration();
  }

  /** Treat everything on screen as already known: nothing is owed to a reader. */
  #resetNarration(): void {
    this.announcement = '';
    this.#words = markdownPlainText(this.#blocks);
    this.#spoken = this.#words;
    this.#previousText = this.#parseable ? this.text : '';
    this.#previousKind = this.stateKind;
  }

  protected override willUpdate(): void {
    const textChanged = this.#parsedText !== this.text;
    if (textChanged) {
      this.#parsedText = this.text;
      this.#blocks = this.#parseable ? parseMarkdown(this.text) : [];
    }
    if (!this.#hasRenderedOnce) {
      this.#resetNarration();
      this.#hasRenderedOnce = true;
      return;
    }
    this.#narrate(textChanged);
  }

  #message(id: string, fallback: string, values?: Record<string, string>): string {
    return formatMessage(getLocaleContext(this), `markdown.${id}`, fallback, values);
  }

  /**
   * The rendered words nobody has heard yet. Measured against what was last
   * spoken rather than accumulated update by update: a marker that closes
   * later rewrites the words before it (`**bo` becomes bold `bo`), and a
   * running buffer would keep the asterisks.
   */
  get #unspoken(): string {
    return this.#words.slice(commonPrefixLength(this.#spoken, this.#words));
  }

  /** Decide what, if anything, a screen reader hears about this update. */
  #narrate(textChanged: boolean): void {
    const kind = this.stateKind;
    const wasStreaming = this.#previousKind === 'streaming';
    const added = textChanged ? this.#readWords() : 0;
    if (kind === 'streaming' && wasStreaming) {
      if (textChanged) this.#narrateGrowth(added);
    } else if (wasStreaming && kind === 'ready') {
      const tail = this.#unspoken.replace(/\s+/g, ' ').trim();
      this.announcement = tail
        ? this.#message('announcement.completeWithTail', '{tail} Content complete.', { tail })
        : this.#message('announcement.complete', 'Content complete.');
      this.#spoken = this.#words;
    } else {
      // Outside a stream, what is on screen is context, not news.
      if (kind === 'streaming') this.announcement = '';
      this.#spoken = this.#words;
    }
    this.#previousKind = kind;
    this.#previousText = this.#parseable ? this.text : '';
  }

  /** Refresh the rendered words; returns how many this update added. */
  #readWords(): number {
    const before = this.#words.length;
    this.#words = markdownPlainText(this.#blocks);
    return this.#words.length - before;
  }

  #narrateGrowth(added: number): void {
    if (!this.text.startsWith(this.#previousText)) {
      this.#spoken = this.#words;
      this.announcement = this.#message('announcement.revised', 'The content was revised.');
      return;
    }
    const pending = this.#unspoken;
    if (added > ANNOUNCEMENT_LIMIT) {
      this.#spoken = this.#words;
      this.announcement = this.#message('announcement.large', 'A large update arrived. Read it in the content.');
    } else if (pending.length >= ANNOUNCEMENT_LIMIT || endsAtNaturalBoundary(pending)) {
      this.#spoken = this.#words;
      this.announcement = pending.replace(/\s+/g, ' ').trim();
    }
  }

  #renderAnchor(target: string, label: TemplateResult | string): TemplateResult {
    // prettier-ignore
    return html`<a class="link" part="link" href=${target} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" aria-describedby="markdown-link-note">${label}</a>`;
  }

  #renderLink(node: Extract<MarkdownInline, { type: 'link' }>): TemplateResult {
    const target = safeLinkTarget(node.href);
    const label = html`${this.#renderInlines(node.children)}`;
    return target === null ? label : this.#renderAnchor(target, label);
  }

  #renderImage(node: Extract<MarkdownInline, { type: 'image' }>, context: LocaleContext): TemplateResult | string {
    const target = safeLinkTarget(node.src);
    const alt = node.alt.trim();
    const label = alt === ''
      ? formatMessage(context, 'markdown.image.unnamed', 'Image')
      : formatMessage(context, 'markdown.image.named', 'Image: {alt}', { alt });
    // Only web addresses: an image is a file to open, never a message to send.
    return target === null || target.startsWith('mailto:') ? label : this.#renderAnchor(target, label);
  }

  #renderInline(node: MarkdownInline, context: LocaleContext): TemplateResult | string {
    switch (node.type) {
      case 'text': return node.value;
      case 'code': return html`<code class="inline-code">${node.value}</code>`;
      case 'break': return html`<br />`;
      case 'strong': return html`<strong>${this.#renderInlines(node.children, context)}</strong>`;
      case 'em': return html`<em>${this.#renderInlines(node.children, context)}</em>`;
      case 'strike': return html`<del>${this.#renderInlines(node.children, context)}</del>`;
      case 'link': return this.#renderLink(node);
      default: return this.#renderImage(node, context);
    }
  }

  #renderInlines(
    nodes: readonly MarkdownInline[],
    context: LocaleContext = getLocaleContext(this),
  ): (TemplateResult | string)[] {
    return nodes.map((node) => this.#renderInline(node, context));
  }

  /**
   * Six literal templates rather than one tag built from the level: a tag name
   * assembled from a value is how a prop becomes markup. `data-level` carries
   * the source's own rank for the stylesheet, so a document nested under an
   * `h4` still reads as a title, a section and a subsection.
   */
  #renderHeading(block: Extract<MarkdownBlock, { type: 'heading' }>): TemplateResult {
    const base = HEADING_LEVELS.indexOf(this.headingLevel);
    const level = Math.min(6, (base === -1 ? HEADING_LEVELS.indexOf(DEFAULT_HEADING_LEVEL) : base) + block.level);
    const content = this.#renderInlines(block.children);
    switch (level) {
      case 1: return html`<h1 class="heading" data-level=${block.level}>${content}</h1>`;
      case 2: return html`<h2 class="heading" data-level=${block.level}>${content}</h2>`;
      case 3: return html`<h3 class="heading" data-level=${block.level}>${content}</h3>`;
      case 4: return html`<h4 class="heading" data-level=${block.level}>${content}</h4>`;
      case 5: return html`<h5 class="heading" data-level=${block.level}>${content}</h5>`;
      default: return html`<h6 class="heading" data-level=${block.level}>${content}</h6>`;
    }
  }

  #renderCode(block: Extract<MarkdownBlock, { type: 'code' }>): TemplateResult {
    const language = block.language === '' ? nothing : html`<span class="code-language">${block.language}</span>`;
    // prettier-ignore
    return html`<div class="code" part="code-block">${language}<pre class="code-body"><code>${block.value}</code></pre></div>`;
  }

  /**
   * A task item says its state in words. The box is drawn for the eye and
   * hidden from a reader, and it is not an input: nothing here can be ticked,
   * and a disabled checkbox would announce a control that does not exist.
   */
  #renderItem(item: MarkdownListItem): TemplateResult {
    if (item.checked === null) return html`<li>${this.#renderBlocks(item.children)}</li>`;
    const status = item.checked
      ? this.#message('task.done', 'Done:')
      : this.#message('task.open', 'To do:');
    // prettier-ignore
    return html`<li class="task" ?data-checked=${item.checked}><span class="task-box" aria-hidden="true">${item.checked ? '\u2713' : nothing}</span><span class="task-status">${status} </span><div class="task-body">${this.#renderBlocks(item.children)}</div></li>`;
  }

  #renderList(block: Extract<MarkdownBlock, { type: 'list' }>): TemplateResult {
    const items = block.items.map((item) => this.#renderItem(item));
    return block.ordered
      ? html`<ol start=${block.start}>${items}</ol>`
      : html`<ul>${items}</ul>`;
  }

  /**
   * The table sits in a region that scrolls sideways, so a wide table never
   * widens the surface. A scrolling region has to be reachable without a
   * pointer, which is why it takes focus and why it has a name.
   */
  #renderTable(block: Extract<MarkdownBlock, { type: 'table' }>): TemplateResult {
    const columns = block.head.map((cell) => inlinePlainText(cell)).join(', ').slice(0, 120);
    const label = this.#message('table.label', 'Table: {columns}', { columns });
    const cells = (row: readonly MarkdownInline[][], head: boolean) =>
      row.map((cell, column) => {
        const align = alignClass(block.align[column]!);
        const content = this.#renderInlines(cell);
        return head ? html`<th scope="col" class=${align}>${content}</th>` : html`<td class=${align}>${content}</td>`;
      });
    const rows = block.rows.map((row) => html`<tr>${cells(row, false)}</tr>`);
    // prettier-ignore
    return html`<div class="table-scroll" part="table" role="region" aria-label=${label} tabindex="0"><table><thead><tr>${cells(block.head, true)}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  #renderBlock(block: MarkdownBlock): TemplateResult {
    switch (block.type) {
      case 'heading': return this.#renderHeading(block);
      case 'paragraph': return html`<p>${this.#renderInlines(block.children)}</p>`;
      case 'code': return this.#renderCode(block);
      case 'quote': return html`<blockquote>${this.#renderBlocks(block.children)}</blockquote>`;
      case 'list': return this.#renderList(block);
      case 'table': return this.#renderTable(block);
      default: return html`<hr />`;
    }
  }

  #renderBlocks(blocks: readonly MarkdownBlock[]): TemplateResult[] {
    return blocks.map((block) => this.#renderBlock(block));
  }

  /** A title line, then the body under it: the shape most Markdown has. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const busy = this.stateKind === 'streaming' ? 'true' : nothing;
    const note = this.#message('link.opensInBrowser', 'Opens in your browser');
    // prettier-ignore
    return html`<div class="root" part="root" aria-busy=${busy}><div class="content" part="content" dir="auto">${this.#renderBlocks(this.#blocks)}</div><span id="markdown-link-note" hidden>${note}</span><span class="announcement visually-hidden" role="status" aria-atomic="true">${this.announcement}</span></div>`;
  }
}

export const MarkdownEntry = defineComponent({
  name: 'Markdown',
  tagName: 'aui-markdown',
  description:
    'Render Markdown as formatted content: headings, emphasis, inline code, links, code blocks labelled with ' +
    'their language, quotes, nested and task lists, rules and tables. Supply the complete text received so far ' +
    'and use state "streaming" until it ends. Set headingLevel so headings nest under the one above. Raw HTML is ' +
    'shown as literal text. Only http, https and mailto links become links, and they open outside the surface. ' +
    'Images are never loaded: each becomes a link carrying its alt text. Code is not highlighted.',
  whenToUse: 'A model or a document supplies Markdown that the person should read formatted.',
  doNotUse:
    'The text must stay exactly as written (use StreamingText), is command output (use TerminalOutput), or ' +
    'carries sources and feedback controls (use AnswerCard).',
  alternatives: ['StreamingText', 'TerminalOutput', 'AnswerCard'],
  props: z.object({
    text: limitedText()
      .max(MARKDOWN_TEXT_LIMIT)
      .describe('Complete Markdown received so far, at most 100000 characters. Longer text shows the error state.'),
    headingLevel: z
      .enum(HEADING_LEVELS)
      .optional()
      .describe('The level a "#" heading renders at; deeper headings follow it and stop at h6. Defaults to h2.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Streaming and offline keep the content received so far.'),
  }),
  elementProperties: [
    { name: 'text', kind: 'string' },
    { name: 'headingLevel', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'content', 'link', 'code-block', 'table', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      text:
        '# Renewal review\n\nRisk sits in **two accounts**; both cite _delayed onboarding_. See the ' +
        '[review notes](https://example.invalid/notes).\n\n- [x] Separate adoption from commercial risk\n' +
        '- [ ] Confirm onboarding dates\n\n| Account | Seats | Risk |\n| :-- | --: | :-: |\n' +
        '| Northwind | 420 | High |\n| Fabrikam | 180 | Medium |\n\n' +
        '```sql\nselect account from renewals where risk > 0.6;\n```',
      headingLevel: 'h2',
      state: 'ready',
    },
  },
  render: ({ props }) => html`
    <aui-markdown
      .text=${props.text ?? ''}
      heading-level=${String(props.headingLevel ?? DEFAULT_HEADING_LEVEL)}
      state=${String(props.state ?? 'ready')}
    ></aui-markdown>
  `,
});

registerComponent(MarkdownEntry);
