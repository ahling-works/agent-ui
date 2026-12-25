import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import styles from './field.css?inline';

/**
 * The question's own shape while it is loading: the label line, then a block
 * the height of the control the slot will hold — and the hint line between
 * them only when this field really has a hint, because `renderReady` hides
 * that paragraph when `hint` is empty and a fixed two-part silhouette would
 * stand a line SHORT of every field that carries one.
 *
 * Two whole templates rather than one with a conditional binding: a child
 * binding at the TOP LEVEL of a silhouette template is dropped by the DOM
 * harness — its marker never survives parsing, and the bound row simply does
 * not render — while a binding nested inside an element is fine. Both of these
 * are all-literal, so neither can hit it.
 */
const SILHOUETTE = html`<span class="sk-line"></span><span class="sk-block"></span>`;

const SILHOUETTE_WITH_HINT = html`<span class="sk-line"></span
  ><span class="sk-line"></span><span class="sk-block"></span>`;

const STATE_COPY = {
  loading: { title: 'Preparing this question' },
  streaming: {
    title: 'This question is still arriving',
    detail: 'Its label and hint are still being written.',
  },
  empty: {
    title: 'Nothing to answer here',
    detail: 'No question has been put to you on this screen.',
    action: 'Ask for what you need',
  },
  error: {
    title: 'Could not show this question',
    detail: 'It arrived without a label, so nothing would name what to type.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this answer was saved',
    detail: 'Your answer may not be saved. Reconnect to check its status.',
    action: 'Reconnect',
  },
  ready: { title: 'Question' },
} as const satisfies SurfaceStateCopy;

/**
 * Sets or clears a boolean ARIA attribute, so a state that goes away actually
 * goes away. `setAttribute(name, 'false')` would not do: `aria-invalid="false"`
 * is a different assertion from no `aria-invalid` at all, and a control that
 * kept a stale `aria-required` after the field stopped requiring it would
 * mislead exactly the reader who cannot see the asterisk disappear.
 */
function setAriaFlag(element: Element, name: string, on: boolean): void {
  if (on) element.setAttribute(name, 'true');
  else element.removeAttribute(name);
}

const FIELD_LABEL_ID = 'field-label';
const FIELD_HINT_ID = 'field-hint';
const FIELD_ERROR_ID = 'field-error';

type OwnedAriaAttribute = 'aria-invalid' | 'aria-required';
type OriginalAriaValues = Partial<Record<OwnedAriaAttribute, string | null>>;

/**
 * The words around one form control: its label, an optional hint, and the
 * error when the current answer cannot be used. The control itself is
 * projected — this component never draws one.
 *
 * It is the primitive an "edit" step needs. A surface that can only offer
 * take-it-or-leave-it has no place to put a corrected answer; a labelled,
 * hint-carrying, error-announcing wrapper is what makes editing an option
 * beside accepting and skipping.
 *
 * ### Why the error is announced but not `aria-describedby`-linked
 *
 * The description this component renders lives in ITS shadow root; the control
 * it describes is a light-DOM child the host owns. An `aria-describedby` IDREF
 * is resolved against the referring element's own tree, and a light-DOM
 * element cannot see an id inside a shadow root — so the attribute would name
 * nothing. A dangling reference is strictly worse than none: the reader gets
 * no description AND the markup asserts that they do. ARIA element reflection
 * (`ariaDescribedByElements`) does not rescue it either — element references
 * may point outward from a shadow tree to its host's tree, never inward from
 * light DOM into a shadow root, so the reference would be dropped by the
 * browser.
 *
 * What this component does instead is what actually reaches a reader:
 *
 *  - the error carries `role="alert"`, so it is announced the moment it
 *    appears, with no association needed;
 *  - the projected control is given `aria-invalid` and `aria-required`, the
 *    two flags that are read on the control itself, everywhere, today.
 *
 * A host that needs the hint text bound to its own control as a description
 * can do it in one line on its own side, where both nodes share a tree.
 */
@customElement('aui-field')
export class Field extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this control is asking for. Read as the control's own name. */
  @property({ type: String }) accessor label = '';

  /** One line of guidance under the label, before anything has gone wrong. */
  @property({ type: String }) accessor hint = '';

  /** What is wrong with the current answer. Announced the moment it is set. */
  @property({ type: String }) accessor error = '';

  /** Whether an answer is needed before this can be submitted. */
  @property({ type: Boolean }) accessor required = false;

  /**
   * Values displaced while this wrapper owns an ARIA flag. Keeping the
   * original value lets a projected control retain semantics supplied by its
   * host after the Field stops asserting that flag or stops owning the child.
   */
  private readonly originalAriaValues = new Map<Element, OriginalAriaValues>();

  /**
   * The elements the host projected into the default slot.
   *
   * Read from `children` rather than `slot.assignedElements()` on purpose: the
   * slot exists only while the field is in its `ready` state, and a control
   * whose ARIA state was wired and then silently un-wired the moment the field
   * went to `loading` would be a worse lie than never wiring it. Children with
   * their own `slot` attribute are excluded because they are, by definition,
   * not what the default slot takes.
   */
  private projectedControls(): Element[] {
    return [...this.children].filter((child) => !child.hasAttribute('slot'));
  }

  /**
   * Puts the two flags a control carries for itself onto the projected
   * control. The field owns these two attributes on its children: it sets
   * them, and it clears them when they stop being true.
   */
  private setOwnedAriaFlag(control: Element, name: OwnedAriaAttribute, on: boolean): void {
    const original = this.originalAriaValues.get(control) ?? {};

    if (on) {
      if (!Object.hasOwn(original, name)) original[name] = control.getAttribute(name);
      this.originalAriaValues.set(control, original);
      setAriaFlag(control, name, true);
      return;
    }

    if (!Object.hasOwn(original, name)) return;
    const value = original[name];
    if (value === null) control.removeAttribute(name);
    else control.setAttribute(name, value!);
    delete original[name];
    if (Object.keys(original).length === 0) this.originalAriaValues.delete(control);
  }

  private restoreProjectedControl(control: Element): void {
    const original = this.originalAriaValues.get(control);
    if (!original) return;
    for (const name of ['aria-invalid', 'aria-required'] as const) {
      if (!Object.hasOwn(original, name)) continue;
      const value = original[name];
      if (value === null) control.removeAttribute(name);
      else control.setAttribute(name, value!);
    }
    this.originalAriaValues.delete(control);
  }

  private wireProjectedControls(): void {
    const projected = new Set(this.projectedControls());

    for (const control of this.originalAriaValues.keys()) {
      if (!projected.has(control)) this.restoreProjectedControl(control);
    }

    for (const control of projected) {
      this.setOwnedAriaFlag(control, 'aria-invalid', this.error !== '');
      this.setOwnedAriaFlag(control, 'aria-required', this.required);
    }
  }

  private projectedFocusTarget(): HTMLElement | undefined {
    return this.projectedControls().find(
      (candidate): candidate is HTMLElement =>
        candidate instanceof HTMLElement &&
        !candidate.hasAttribute('disabled') &&
        (candidate as HTMLElement & { disabled?: boolean }).disabled !== true,
    );
  }

  /** Focus the one projected control so label and Blazor calls share one public contract. */
  override focus(options?: FocusOptions): void {
    this.projectedFocusTarget()?.focus(options);
  }

  private focusProjectedControl(): void {
    this.focus();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    for (const control of [...this.originalAriaValues.keys()]) this.restoreProjectedControl(control);
    super.disconnectedCallback();
  }

  protected override updated(): void {
    this.wireProjectedControls();
  }

  /**
   * A question's own shape, hint line included when this field has one. The
   * generic three lines stand in for a stack of text this component never
   * draws, so the real question would displace them the moment it arrived.
   *
   * The block's height is the one thing this component cannot know — the slot
   * holds a control Field never sizes — so `field.css` declares the default
   * single-line control height rather than measuring light DOM that is not
   * laid out while the field is loading.
   */
  protected override renderLoading(): TemplateResult {
    return this.hint ? SILHOUETTE_WITH_HINT : SILHOUETTE;
  }

  /**
   * Its box is the label, the optional hint, the slotted control and the
   * optional error, stacked — a shape neither this component nor its own
   * silhouette can size in the abstract, since the slot holds a control
   * Field never draws. So both arrival states keep that exact box instead of
   * a state block of their own (`docs/components/states.md`, "Reserved
   * size"): `renderReady()` renders as the spacer, real projected control
   * included, and the silhouette above is laid over it rather than guessing
   * the control's height. `renderReady()` is already honest with blank
   * props — an empty `label`/`hint`/`error` render as empty or hidden nodes,
   * and a field with no projected child yet renders an empty `<slot>`.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    // Every node renders every time, hidden rather than absent. `role="alert"`
    // is announced most reliably when the live region is already mounted and
    // its CONTENT changes — the same reasoning ActionCard's status line
    // records. A node that appears and disappears is a weaker signal.
    return html`
      <div class="field" part="root">
        <span id=${FIELD_LABEL_ID} class="label" part="label" @click=${this.focusProjectedControl}>
          ${this.label}<span class="required" aria-hidden="true" ?hidden=${!this.required}>*</span>
        </span>

        <p id=${FIELD_HINT_ID} class="hint" part="hint" ?hidden=${!this.hint}>${this.hint}</p>

        <div class="control">
          <slot @slotchange=${() => this.wireProjectedControls()}></slot>
        </div>

        <p id=${FIELD_ERROR_ID} class="error" part="error" role="alert" ?hidden=${!this.error}>${this.error}</p>
      </div>
    `;
  }
}

export const FieldEntry = defineComponent({
  name: 'Field',
  tagName: 'aui-field',
  description:
    'Wrap one form control in the words a person needs to answer it: a label, an optional ' +
    'hint, and an error when the current answer cannot be used. Put the control itself — a ' +
    'TextInput, or any control the host already owns — in the default slot; this wrapper never ' +
    'draws one. Set error only while something is actually wrong with the answer, because it ' +
    'is announced the moment it appears. Use it wherever a person may correct a value rather ' +
    'than only take it or leave it.',
  props: z.object({
    label: z
      .string()
      .describe('What this control is asking for, e.g. "Work email". Read as the control"s name.'),
    hint: z
      .string()
      .optional()
      .describe('One line of guidance under the label, for before anything has gone wrong.'),
    error: z
      .string()
      .optional()
      .describe(
        'What is wrong with the current answer, in a person"s words. Announced as soon as it is set; leave it empty while the answer is usable.',
      ),
    required: z
      .boolean()
      .optional()
      .describe('Whether an answer is needed before this can be submitted.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the question itself can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'hint', kind: 'string' },
    { name: 'error', kind: 'string' },
    { name: 'required', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: ['root', 'label', 'hint', 'error', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Work email',
      hint: 'We use this to send the workspace invitation.',
      error: 'This address is missing an @.',
      required: true,
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-field
      label=${String(props.label ?? '')}
      hint=${String(props.hint ?? '')}
      error=${String(props.error ?? '')}
      ?required=${props.required === true}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-field>
  `,
});

registerComponent(FieldEntry);
