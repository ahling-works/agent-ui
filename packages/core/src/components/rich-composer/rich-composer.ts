import { html, css, nothing, unsafeCSS, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { ref, createRef, type Ref } from 'lit/directives/ref.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import * as z from 'zod';
import { wholeNumber } from '@ahling_dev/agent-ui-core/prop-schemas';
import styles from './rich-composer.css?inline';

const STATE_COPY = {
  loading: { title: 'Getting this composer ready' },
  streaming: {
    title: 'This composer is still arriving',
    detail: 'Formatting controls are not settled yet.',
  },
  empty: {
    title: 'Nothing to write to here',
    detail: 'No message is attached to this composer.',
    action: 'Open a message',
  },
  error: {
    title: 'Could not show this composer',
    detail: 'It arrived with nothing to name the box, so what to type here is unknown.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this draft was sent',
    detail: 'Your draft may not be saved. Reconnect before sending it.',
    action: 'Reconnect',
  },
  ready: { title: 'Rich message composer' },
} as const satisfies SurfaceStateCopy;

/** One toolbar tool, in tab order. Index is the roving-tabindex position. */
type ToolIndex = 0 | 1 | 2 | 3 | 4;
const TOOL_COUNT = 5;

/**
 * The only tags a format press or the initial `html` prop is expected to
 * carry. Not a security boundary against the `html` prop itself — the host
 * is the authority for that, exactly as it is for `aui-message-composer`,
 * and this component never runs a payload through an allowlist to decide
 * whether to render it. It is a STRUCTURAL cleanup pass for the handful of
 * stray wrapper elements Chromium's own `execCommand` and IME composition
 * are known to leave behind (a `<div>` on a bare Enter without
 * `defaultParagraphSeparator`, a `<span>` from an autocorrect insertion) —
 * unwrapped rather than dropped, so the text inside is never lost.
 */
const STRUCTURAL_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A']);

/**
 * Foreign elements that carry a LINE BOUNDARY of their own, mirroring the
 * extraction source's own `BLOCK_LIKE` set. These must not simply be
 * unwrapped: `<div>a</div><div>b</div>` unwrapped straight to text reads as
 * one running line "ab", silently welding together two paragraphs a person
 * deliberately separated. Renamed to `<p>` instead, so the boundary survives
 * the cleanup that removed the element carrying it.
 */
const BLOCK_LIKE_FOREIGN = new Set([
  'DIV', 'SECTION', 'ARTICLE', 'ASIDE', 'HEADER', 'FOOTER',
  'H1', 'H4', 'H5', 'H6', 'PRE', 'ADDRESS', 'DD', 'DL', 'DT', 'TABLE', 'TR',
]);

/**
 * One seam for the deprecated formatting API, exactly as the Blazor
 * extraction source (`wagonworks-installer` `rich-text.js`) keeps it in one
 * place. Guarded rather than assumed: `document.execCommand` does not exist
 * in every test runtime, and a runtime that has it may still refuse a given
 * command by returning `false`.
 */
function run(command: string, value?: string): boolean {
  return typeof document.execCommand === 'function'
    ? document.execCommand(command, false, value ?? undefined)
    : false;
}

function queryState(command: string): boolean | undefined {
  if (typeof document.queryCommandState !== 'function') return undefined;
  try {
    return document.queryCommandState(command);
  } catch {
    return undefined;
  }
}

/** `https://` or `mailto:` only — the same rule the sanitising authority applies. */
function allowedHref(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' || url.protocol === 'mailto:' ? url.href : null;
  } catch {
    return null;
  }
}

function unwrapForeign(root: HTMLElement): void {
  for (const child of Array.from(root.children)) {
    // Clean the child's own descendants FIRST, regardless of what happens to
    // the child itself next: `<div><span>x</span></div>` must still lose its
    // `<span>` even though the `<div>` around it is about to be rewritten,
    // not skipped because its parent was never a structural tag.
    unwrapForeign(child as HTMLElement);
    if (STRUCTURAL_TAGS.has(child.tagName)) continue;
    if (child.tagName === 'HR') {
      // No children to preserve, but still a line boundary.
      child.replaceWith(document.createElement('br'));
      continue;
    }
    if (BLOCK_LIKE_FOREIGN.has(child.tagName)) {
      const paragraph = document.createElement('p');
      while (child.firstChild) paragraph.appendChild(child.firstChild);
      child.replaceWith(paragraph);
      continue;
    }
    // Inline foreign (SPAN, FONT, ...): unwrap, don't drop — the text a
    // person typed must survive even when the element carrying it should
    // not have.
    while (child.firstChild) root.insertBefore(child.firstChild, child);
    child.remove();
  }
}

const TEST_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;
function safeTestId(value: unknown): string | typeof nothing {
  return typeof value === 'string' && TEST_ID.test(value) ? value : nothing;
}

/**
 * The formatted body a person writes into, with its own toolbar: bold,
 * italic, underline, a bulleted list, and a link.
 *
 * ### Why this is not `aui-prompt-composer`
 *
 * `aui-prompt-composer` carries one plain string and submits it with
 * Enter; Shift+Enter is the only other key it knows. This component carries
 * HTML, submits with Ctrl+Enter (plain Enter starts a new paragraph, because
 * a rich document needs paragraph breaks the way a chat line never does),
 * and owns a five-tool WAI-ARIA toolbar with a link sub-panel that
 * `aui-prompt-composer` has no reason to grow. Folding this in would have
 * forked `value: string` into a `value | html` union for every consumer of
 * the plain composer, and handed the roving-tabindex toolbar and the
 * paste/drop discipline below to a component that never asked for either.
 * `aui-message-composer` was the other candidate and is not it either: it
 * is explicit that it "never sanitizes or interprets HTML" — its body is a
 * plain `<textarea>` over HTML SOURCE text, previewed as escaped text, never
 * rendered live. This is the first catalog entry that actually renders and
 * edits live HTML, which is exactly why it owns the paste/drop discipline
 * below rather than reusing either sibling's.
 *
 * ### The `html` prop is controlled, not read-once
 *
 * The Blazor extraction source reads its initial HTML once at mount and
 * ignores every later write to the same effect — Blazor's own answer is to
 * recreate the component with a new `@key` when the host needs to reset it.
 * A custom element has no equivalent of remount-by-key, and an A2UI
 * declarative host cannot reach in and force one, so this component instead
 * compares an incoming `html` to the value it last REPORTED
 * (`aui-rich-composer-changed` or `-submitted`): a value that matches is
 * the host echoing back what this component already told it and is left
 * alone (typing is never interrupted to replay its own edit), and a value
 * that differs is a genuine host-initiated replacement — a cleared draft
 * after send, a restored draft from storage — and is reseeded into the
 * editable region. `aui-prompt-composer` already treats `value` as fully
 * controlled for the same reason; this keeps that promise for a value the
 * DOM itself owns between edits.
 *
 * ### Paste and drop carry text only
 *
 * The extraction source cleans pasted HTML against an allowlist that
 * mirrors a C# sanitising authority on the other side of a JS interop call.
 * This component has no such authority to mirror, and "never renders raw
 * HTML it did not receive already sanitized" is satisfied by construction
 * instead of by a client-side copy of somebody else's allowlist: paste and
 * drop both insert `text/plain` only, so the one place untrusted markup
 * could otherwise enter — a paste from an arbitrary web page, a drag from
 * one — never reaches the DOM as markup at all. The five formatting
 * commands still produce their own markup, entirely browser-generated and
 * never attacker-controlled, and `unwrapForeign` cleans up the rare stray
 * wrapper the browser itself leaves behind.
 *
 * ### Not form-associated
 *
 * Ten catalog entries put their value into a `<form>`'s entry list
 * (`form-association.ts`); this is deliberately not an eleventh. Those ten
 * agree on what their value IS the moment `formValue()` is asked — a
 * string, a tick, a file list. An in-progress HTML draft has no such
 * uncontested single answer (the sanitised markup? its visible text? at
 * what save point?), and inventing one to collect a form-association credit
 * this component was never asked for is exactly the kind of unjustified
 * shortcut the guard's own test names the ten entries to guard against.
 *
 * Reports the draft and when a person is done writing it; it never sends
 * anything, has no transport, and never calls Graph or any other network
 * (P1). A visible send affordance is the host's, exactly as the extraction
 * source leaves it to `ChatSendCard` — put one in the `toolbar` slot.
 */
@customElement('aui-rich-composer')
export class RichComposer extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The draft, as sanitized HTML the host already produced or accepted. */
  @property({ attribute: false }) accessor html = '';

  /** The box's accessible name. Carried by the control itself; see `aui-text-input`. */
  @property({ type: String }) accessor label = 'Message';

  /** Whether the box is out of action entirely — not focusable, not editable. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether what was last submitted is still being worked on. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;

  /** The most visible (non-markup) characters accepted on paste or drop. 0 leaves it unlimited. */
  @property({ type: Number, attribute: 'max-visible-length' }) accessor maxVisibleLength = 0;

  /** One host-composed line such as "120 of 4,000 characters". Empty renders no count. */
  @property({ type: String, attribute: 'count-copy' }) accessor countCopy = '';

  /** Controlled-only stable selector forwarded to the contenteditable body. */
  @property({ attribute: false }) accessor fieldTestId = '';

  @state() private accessor isBold = false;
  @state() private accessor isItalic = false;
  @state() private accessor isUnderline = false;
  @state() private accessor isBulletList = false;
  @state() private accessor isLinkOpen = false;
  @state() private accessor linkRefused = false;
  @state() private accessor linkDraft = '';
  @state() private accessor activeTool: ToolIndex = 0;

  /**
   * The live contenteditable node, tracked through a callback ref rather than
   * `createRef()`: `renderArrivingLayout` wraps `renderReady()` in a
   * differently-shaped outer template for `loading`/`streaming`, so an
   * arrival-state transition gives this element a BRAND NEW node, not the
   * one a `firstUpdated`-style seed would have found. The callback fires on
   * every attach, including that one.
   */
  private editorEl: HTMLDivElement | null = null;
  private readonly bindEditor = (el: Element | undefined): void => {
    this.editorEl = (el as HTMLDivElement | undefined) ?? null;
    if (this.editorEl) {
      // Set on every attach, not once globally: it is a document-wide
      // Chromium setting the extraction source's own JS module sets at
      // mount (`rich-text.js`, `run('defaultParagraphSeparator', 'p')`),
      // idempotent and cheap to repeat. Without it a bare Enter wraps the
      // new line in a `<div>` instead of a `<p>`, and `unwrapForeign` above
      // would otherwise weld that line straight back onto the one before it
      // on the very next edit — the one case its own doc comment names.
      run('defaultParagraphSeparator', 'p');
      this.seedEditor();
    }
  };
  private readonly toolRefs: Ref<HTMLButtonElement>[] = [createRef(), createRef(), createRef(), createRef(), createRef()];
  /** The content this component actually owns right now — see the class doc. */
  private seed = '';
  private lastReported: string | undefined;
  private savedRange: Range | null = null;
  private draftRevision = 0;
  private readonly onSelectionChange = () => this.syncSelectionState();

  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    return kind === 'ready' && this.label.trim() === '' ? 'error' : kind;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    document.addEventListener('selectionchange', this.onSelectionChange);
  }

  override disconnectedCallback(): void {
    this.draftRevision++;
    document.removeEventListener('selectionchange', this.onSelectionChange);
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has('html')) return;
    // The very first assignment always seeds; after that only a genuine
    // host-initiated replacement does (see the class doc). `lastReported`
    // stays `undefined` until this component has reported anything, so a
    // host that supplies `html` before any edit still seeds correctly.
    if (this.lastReported === undefined || this.html !== this.lastReported) {
      this.seed = this.html;
      // If the editable node does not exist yet (first render), `bindEditor`
      // seeds it from `this.seed` the moment it attaches — no ordering gap.
      if (this.editorEl) this.seedEditor();
    }
  }

  /** Returns keyboard focus to the editable draft. */
  override focus(options?: FocusOptions): void {
    if (this.disabled) return;
    this.editorEl?.focus(options);
  }

  /**
   * Capture the draft's selection before opening a host picker. Calling the
   * returned function once restores the selection and optionally inserts plain
   * text under the editor's length limit. An edited or detached draft rejects
   * the capture. With no selection in the draft, capture its end.
   */
  captureInsertionPoint(): ((text?: string) => boolean) | null {
    const editor = this.editorEl;
    if (this.disabled || !this.isConnected || !editor) return null;
    const selection = this.editorSelection();
    const current = selection?.rangeCount ? selection.getRangeAt(0) : null;
    const range = current && editor.contains(current.commonAncestorContainer)
      ? current.cloneRange()
      : this.draftEnd(editor);
    const revision = this.draftRevision;
    const supplied = this.html;
    let used = false;
    return (text) => {
      if (used) return false;
      used = true;
      return this.restoreInsertionPoint({ editor, range, revision, supplied, text });
    };
  }

  private draftEnd(editor: HTMLElement): Range {
    const range = editor.ownerDocument.createRange();
    range.selectNodeContents(editor.lastChild ?? editor);
    range.collapse(false);
    return range;
  }

  private restoreInsertionPoint({ editor, range, revision, supplied, text }: {
    editor: HTMLDivElement;
    range: Range;
    revision: number;
    supplied: string;
    text: string | undefined;
  }): boolean {
    if (this.disabled || this.editorEl !== editor || revision !== this.draftRevision) return false;
    if (this.html !== supplied && this.html !== this.lastReported) return false;
    if (!editor.contains(range.commonAncestorContainer)) return false;
    this.focus({ preventScroll: true });
    const selection = this.editorSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    selection.addRange(range);
    return text === undefined || this.insertPlainText(text);
  }

  private seedEditor(): void {
    const editor = this.editorEl;
    if (!editor) return;
    // Assigned imperatively, outside Lit's template diffing — exactly the
    // discipline the extraction source's JS module keeps ("nothing here
    // ever writes into it" from Lit's own render). Lit never owns a byte of
    // this element's children.
    this.draftRevision++;
    editor.innerHTML = this.seed;
  }

  private report(name: 'aui-rich-composer-changed' | 'aui-rich-composer-submitted'): void {
    const editor = this.editorEl;
    const currentHtml = editor?.innerHTML ?? this.seed;
    const visibleLength = editor?.textContent?.length ?? 0;
    this.seed = currentHtml;
    this.lastReported = currentHtml;
    this.dispatchEvent(
      new CustomEvent(name, {
        detail: { html: currentHtml, visibleLength },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private onInput(): void {
    if (this.disabled) return;
    const editor = this.editorEl;
    if (editor) {
      unwrapForeign(editor);
      for (const anchor of editor.querySelectorAll('a:not([rel])')) {
        anchor.setAttribute('rel', 'noopener noreferrer');
      }
    }
    this.draftRevision++;
    this.report('aui-rich-composer-changed');
  }

  /** Characters left before `maxVisibleLength`, or `null` for no cap. */
  private roomFor(replacing: number): number | null {
    if (this.maxVisibleLength <= 0) return null;
    const editor = this.editorEl;
    const currentLength = editor?.textContent?.length ?? 0;
    return Math.max(0, this.maxVisibleLength - (currentLength - replacing));
  }

  private editorSelection(): Selection | null {
    // `ShadowRoot.getSelection` is a real, shipping, Chromium-only API with
    // no entry in the DOM lib TypeScript ships — the same non-standard
    // surface the extraction source's own JS module leans on ("Chromium is
    // the only runtime"). Read through an unknown-shaped optional rather
    // than widening the ambient `ShadowRoot` type for one call site.
    const shadowSelection = (
      this.shadowRoot as unknown as { getSelection?: () => Selection | null } | null
    )?.getSelection?.();
    return shadowSelection ?? document.getSelection();
  }

  private selectedLength(): number {
    const editor = this.editorEl;
    const selection = this.editorSelection();
    if (!editor || !selection || selection.rangeCount === 0) return 0;
    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return 0;
    return range.cloneContents().textContent?.length ?? 0;
  }

  /** Text only — see the class doc for why this is the whole sanitising story. */
  private insertPlainText(text: string): boolean {
    const room = this.roomFor(this.selectedLength());
    const bounded = room === null ? text : text.slice(0, room);
    return bounded !== '' && run('insertText', bounded);
  }

  private onPaste(event: ClipboardEvent): void {
    if (this.disabled) return;
    event.preventDefault();
    this.insertPlainText(event.clipboardData?.getData('text/plain') ?? '');
  }

  private onDrop(event: DragEvent): void {
    event.preventDefault();
    if (this.disabled) return;
    this.insertPlainText(event.dataTransfer?.getData('text/plain') ?? '');
  }

  private focusEditor(): void {
    this.editorEl?.focus();
  }

  private applyFormat(command: string, which: 'isBold' | 'isItalic' | 'isUnderline' | 'isBulletList'): void {
    if (this.disabled) return;
    this.focusEditor();
    const ran = run(command);
    const reflected = queryState(command);
    if (reflected !== undefined) this[which] = reflected;
    else if (ran) this[which] = !this[which];
  }

  /** Follows the caret so the pressed tools stay honest when it moves without a press. */
  private syncSelectionState(): void {
    const editor = this.editorEl;
    if (!editor || this.shadowRoot?.activeElement !== editor) return;
    const bold = queryState('bold');
    const italic = queryState('italic');
    const underline = queryState('underline');
    const list = queryState('insertUnorderedList');
    if (bold !== undefined) this.isBold = bold;
    if (italic !== undefined) this.isItalic = italic;
    if (underline !== undefined) this.isUnderline = underline;
    if (list !== undefined) this.isBulletList = list;
  }

  private toggleLink(): void {
    if (this.disabled) return;
    this.isLinkOpen = !this.isLinkOpen;
    this.linkRefused = false;
    this.linkDraft = '';
    if (this.isLinkOpen) {
      const selection = document.getSelection();
      const editor = this.editorEl;
      this.savedRange =
        selection && selection.rangeCount > 0 && editor && editor.contains(selection.anchorNode)
          ? selection.getRangeAt(0).cloneRange()
          : null;
    }
  }

  private closeLink(): void {
    this.isLinkOpen = false;
    this.linkRefused = false;
    this.linkDraft = '';
  }

  private applyLink(): void {
    const href = allowedHref(this.linkDraft);
    if (!href) {
      this.linkRefused = true;
      return;
    }
    this.focusEditor();
    const selection = document.getSelection();
    if (this.savedRange && selection) {
      selection.removeAllRanges();
      selection.addRange(this.savedRange);
    }
    this.savedRange = null;
    if (selection?.isCollapsed) {
      // Built as a real element and serialized, never string-concatenated:
      // `outerHTML` escapes the attribute and text content for us, the same
      // property-assignment discipline the extraction source's JS module
      // uses (`a.href = safe; a.textContent = safe`) rather than a template
      // literal that would have to re-invent that escaping by hand.
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = href;
      run('insertHTML', anchor.outerHTML);
    } else {
      run('createLink', href);
    }
    this.closeLink();
    this.onInput();
  }

  private onLinkFieldKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter') this.applyLink();
  }

  private onEditorKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey) || event.isComposing) return;
    event.preventDefault();
    if (this.disabled || this.busy) return;
    this.report('aui-rich-composer-submitted');
  }

  private focusTool(index: ToolIndex): void {
    this.activeTool = index;
    this.toolRefs[index]?.value?.focus();
  }

  private onToolbarKeyDown(event: KeyboardEvent): void {
    const next: number = event.key === 'ArrowRight' ? (this.activeTool + 1) % TOOL_COUNT
      : event.key === 'ArrowLeft' ? (this.activeTool + TOOL_COUNT - 1) % TOOL_COUNT
      : event.key === 'Home' ? 0
      : event.key === 'End' ? TOOL_COUNT - 1
      : -1;
    if (next < 0) return;
    event.preventDefault();
    this.focusTool(next as ToolIndex);
  }

  private toolTabIndex(index: ToolIndex): number {
    return index === this.activeTool ? 0 : -1;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-circle"></span><span class="sk-circle"></span
      ><span class="sk-circle"></span><span class="sk-circle"></span><span class="sk-circle"></span
      ></span><span class="sk-block"></span>`;
  }

  protected override renderReady(): TemplateResult {
    const countId = 'rc-count';
    const hasCount = this.countCopy.trim() !== '';
    return html`
      <div class="root" part="root" aria-busy=${this.busy ? 'true' : nothing} aria-disabled=${this.disabled ? 'true' : nothing}>
        <div class="toolbar" part="toolbar" role="toolbar" aria-label="Formatting" @keydown=${(e: KeyboardEvent) => this.onToolbarKeyDown(e)}>
          <button type="button" class="tool" part="tool" ${ref(this.toolRefs[0])}
            aria-label="Bold" aria-pressed=${this.isBold ? 'true' : 'false'} tabindex=${this.toolTabIndex(0)}
            ?disabled=${this.disabled} @focus=${() => { this.activeTool = 0; }}
            @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.applyFormat('bold', 'isBold')}
          ><strong aria-hidden="true">B</strong></button>
          <button type="button" class="tool" part="tool" ${ref(this.toolRefs[1])}
            aria-label="Italic" aria-pressed=${this.isItalic ? 'true' : 'false'} tabindex=${this.toolTabIndex(1)}
            ?disabled=${this.disabled} @focus=${() => { this.activeTool = 1; }}
            @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.applyFormat('italic', 'isItalic')}
          ><em aria-hidden="true">I</em></button>
          <button type="button" class="tool" part="tool" ${ref(this.toolRefs[2])}
            aria-label="Underline" aria-pressed=${this.isUnderline ? 'true' : 'false'} tabindex=${this.toolTabIndex(2)}
            ?disabled=${this.disabled} @focus=${() => { this.activeTool = 2; }}
            @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.applyFormat('underline', 'isUnderline')}
          ><u aria-hidden="true">U</u></button>
          <button type="button" class="tool" part="tool" ${ref(this.toolRefs[3])}
            aria-label="Bulleted list" aria-pressed=${this.isBulletList ? 'true' : 'false'} tabindex=${this.toolTabIndex(3)}
            ?disabled=${this.disabled} @focus=${() => { this.activeTool = 3; }}
            @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.applyFormat('insertUnorderedList', 'isBulletList')}
          ><span aria-hidden="true">&#8801;</span></button>
          <button type="button" class="tool" part="tool" ${ref(this.toolRefs[4])}
            aria-label="Link" aria-expanded=${this.isLinkOpen ? 'true' : 'false'} tabindex=${this.toolTabIndex(4)}
            ?disabled=${this.disabled} @focus=${() => { this.activeTool = 4; }}
            @mousedown=${(e: Event) => e.preventDefault()} @click=${() => this.toggleLink()}
          ><span aria-hidden="true">&#128279;</span></button>
          <slot name="toolbar"></slot>
        </div>

        ${this.isLinkOpen ? html`
          <!-- No \`part\` here on purpose: this panel is gated on internal
               state a host can never reach through the props schema, so
               \`tools/guards/parts-contract.test.ts\`'s variant sweep — which
               only varies host-controllable props — could never observe a
               declared part here and would fail the "declared is emitted"
               half of its contract forever. -->
          <div class="link-panel">
            <label class="link-label" for="rc-link-field">Link address</label>
            <input type="url" class="link-field" id="rc-link-field" placeholder="https://example.com" .value=${this.linkDraft}
              aria-describedby=${this.linkRefused ? 'rc-link-problem' : nothing}
              @input=${(e: Event) => { this.linkDraft = (e.target as HTMLInputElement).value; }}
              @keydown=${(e: KeyboardEvent) => this.onLinkFieldKeyDown(e)} />
            <button type="button" class="link-apply" @click=${() => this.applyLink()}>Add link</button>
            <button type="button" class="link-cancel" @click=${() => this.closeLink()}>Cancel</button>
            ${this.linkRefused ? html`<span id="rc-link-problem" class="link-problem" role="status">Use an HTTPS URL or a mailto: link.</span>` : nothing}
          </div>
        ` : nothing}

        <div
          ${ref(this.bindEditor)}
          class="field"
          part="field"
          role="textbox"
          aria-multiline="true"
          aria-label=${this.label}
          aria-keyshortcuts="Control+Enter"
          aria-describedby=${hasCount ? countId : nothing}
          data-testid=${safeTestId(this.fieldTestId)}
          contenteditable=${this.disabled ? 'false' : 'true'}
          @input=${() => this.onInput()}
          @paste=${(e: ClipboardEvent) => this.onPaste(e)}
          @drop=${(e: DragEvent) => this.onDrop(e)}
          @keydown=${(e: KeyboardEvent) => this.onEditorKeyDown(e)}
        ></div>

        <p class="count" part="count" id=${countId} ?hidden=${!hasCount}>${this.countCopy}</p>
      </div>
    `;
  }
}

export const RichComposerEntry = defineComponent({
  name: 'RichComposer',
  tagName: 'aui-rich-composer',
  description:
    'Take a formatted draft a person is writing — bold, italic, underline, a bulleted list, a ' +
    'link — and report it as sanitized HTML, live as they edit and again when they finish. ' +
    'Ctrl+Enter (or Cmd+Enter) reports the finished draft; plain Enter starts a new paragraph, ' +
    'because a formatted document needs paragraph breaks the way a single-line chat message ' +
    'never does. Pasting or dropping content always carries plain text into the draft, never ' +
    'markup, so nothing unsanitized can enter through this component. The host supplies the ' +
    'initial draft already sanitized and stays authoritative for anything past that boundary: ' +
    'this reports text and never sends, saves, or interprets a link as approved. Put a visible ' +
    'send control in the "toolbar" slot; a step a person must agree to before it happens ' +
    'belongs in an ActionCard.',
  whenToUse:
    'Give a person a place to write a short formatted document — bold, italic, underline, a ' +
    'list, a link — inside chat or a review surface. Use "html" as a controlled value the host ' +
    'owns between edits, and set busy while the last submission is still being worked on.',
  doNotUse:
    'Do not use it for a single plain-text line or chat message — use TextInput or ' +
    'PromptComposer, which submit on Enter rather than Ctrl+Enter. Do not use it as a consent ' +
    'control; it reports text and nothing else.',
  alternatives: ['PromptComposer', 'MessageComposer', 'TextInput', 'ActionCard'],
  a2uiEligibility: 'a2ui-eligible',
  props: z.object({
    html: z
      .string()
      .describe(
        'The controlled draft as sanitized HTML. The host supplies it already sanitized; this ' +
          'component reports edits back the same way. A value that matches what this component ' +
          'last reported is left alone; a value that differs replaces the draft (a host-initiated ' +
          'reset).',
      ),
    label: z
      .string()
      .optional()
      .describe('The draft"s accessible name. Carried by the control itself. Defaults to "Message".'),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the draft is out of action entirely — not focusable and not editable.'),
    busy: z
      .boolean()
      .optional()
      .describe('Whether what was last submitted is still being worked on. Ctrl+Enter is ignored ' +
        'while true; the draft stays editable. Defaults to false.'),
    maxVisibleLength: wholeNumber()
      .nonnegative()
      .optional()
      .describe(
        'The most visible (non-markup) characters accepted from a paste or drop. Use 0 to leave ' +
          'it unlimited. Typing past this is not blocked; it is the host"s to enforce at submit.',
      ),
    countCopy: z
      .string()
      .optional()
      .describe(
        'One host-composed line such as "120 of 4,000 characters". Wired to the draft with ' +
          '`aria-describedby`. Leave empty to show no count.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the draft can be written in.'),
  }),
  elementProperties: [
    { name: 'html', kind: 'string' },
    { name: 'label', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'busy', kind: 'boolean' },
    { name: 'maxVisibleLength', kind: 'number' },
    { name: 'countCopy', kind: 'string' },
    {
      name: 'fieldTestId',
      kind: 'string',
      description:
        'Controlled-only stable data-testid forwarded to the contenteditable draft. Accepts ' +
        '1-128 letters, digits, periods, underscores, colons or hyphens. It is absent from the ' +
        'model-facing props schema and cannot inject attributes or markup.',
    },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Changed: {
      browserName: 'aui-rich-composer-changed',
      description: 'Report the draft after every edit, live — the same moment the extraction ' +
        'source"s OnChanged fires.',
      detail: z.object({
        html: z.string().describe('The draft as sanitized HTML after this edit.'),
        visibleLength: wholeNumber().nonnegative().describe('The visible (non-markup) character count.'),
      }),
    },
    Submitted: {
      browserName: 'aui-rich-composer-submitted',
      description: 'Report the finished draft on Ctrl+Enter or Cmd+Enter. The draft is not cleared ' +
        '— the host owns "html" and clears it by setting a new value.',
      detail: z.object({
        html: z.string().describe('The draft as sanitized HTML at the moment of submission.'),
        visibleLength: wholeNumber().nonnegative().describe('The visible (non-markup) character count.'),
      }),
    },
  },
  acceptsChildren: true,
  slots: [
    {
      name: 'toolbar',
      description: 'Host controls placed after the five built-in formatting tools, such as a send control.',
    },
  ],
  parts: ['root', 'toolbar', 'tool', 'field', 'count', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      html: '<p>Summarise what changed in this workspace <b>last week</b></p>',
      label: 'Message',
      disabled: false,
      busy: false,
      maxVisibleLength: 4000,
      countCopy: '52 of 4,000 characters',
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => {
    const toolbar = children('toolbar');
    return html`<aui-rich-composer
      .html=${String(props.html ?? '')}
      label=${String(props.label ?? 'Message')}
      ?disabled=${props.disabled === true}
      ?busy=${props.busy === true}
      max-visible-length=${Number(props.maxVisibleLength ?? 0)}
      count-copy=${String(props.countCopy ?? '')}
      state=${String(props.state ?? 'ready')}
      @aui-rich-composer-changed=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-rich-composer-submitted=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${toolbar == null || toolbar === nothing ? nothing : html`<span slot="toolbar">${toolbar}</span>`}</aui-rich-composer>`;
  },
});

registerComponent(RichComposerEntry);
