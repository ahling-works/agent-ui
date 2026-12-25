import { LitElement, html, css, unsafeCSS, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { FormAssociation } from '../../form-association.js';
import styles from './toggle.css?inline';
import { stateStyles } from '../../state-styles.js';
import { renderArrivingLayout, renderStateBody } from '../../surface-element.js';

/** What a form says when this switch is required and still off. */
const REQUIRED_MESSAGE = 'This switch has to be on before the form can be sent.';

/**
 * The switch's own shape while it is loading: the one rounded panel the switch
 * card is, and the description line under it ONLY when this switch actually
 * has a description — the ready layout hides that paragraph when
 * `description` is empty, so a silhouette that always drew it would stand a
 * line taller than the layout it replaces.
 *
 * Its size is not stated anywhere: the silhouette is laid over the real switch
 * (`renderArrivingLayout`, the reserved-size contract in
 * `docs/components/states.md`), so the panel is the card's own height and
 * width and the line is the paragraph's, and `toggle.css` states only the
 * radius and the line's thickness.
 *
 * Two module constants rather than one call, because each is the same template
 * every time and Lit compares by identity — and this component extends
 * `LitElement` directly, so the silhouette travels as the last argument of the
 * free `renderStateBody` rather than as a `renderLoading()` override. Neither
 * ends on a binding: a trailing `${…}` is the one template position happy-dom
 * mis-parses.
 */
const SILHOUETTE = html`<span class="sk-block"></span>`;

const SILHOUETTE_WITH_DESCRIPTION = html`<span class="sk-block"></span><span class="sk-line"></span>`;

const STATE_COPY = {
  loading: { title: 'Loading this setting' },
  streaming: {
    title: 'The setting is still arriving',
    detail: 'Its current position is not known yet.',
  },
  empty: {
    title: 'No setting to show',
    detail: 'Nothing here can be switched on or off.',
    action: 'Ask a different question',
  },
  error: {
    title: 'Could not show this setting',
    detail: 'It arrived without anything to label the two positions.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this setting was saved',
    detail: 'The last confirmed position remains until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Setting' },
} as const;

const MAX_LABEL_LENGTH = 200;
const MAX_POSITION_LABEL_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 500;

type StateKind = keyof typeof STATE_COPY;

/**
 * One labelled two-position switch for an either/or answer.
 *
 * **This captures a preference; it is NOT an approval gate.** A toggle records
 * a standing choice — broad context or only actionable items — and nothing it
 * emits authorises an action. Anything a human must approve before it happens
 * belongs in `aui-action-card`, whose confirm and decline controls are
 * projected light-DOM children of the host app, so a blocked or failed custom
 * element can never take the consent control down with it (this repo's issue
 * #18). Never label a toggle as consent — "Allow this" is an approval, and an
 * approval must not live inside a shadow root.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). `checked` is host-controlled: a press reports the opposite
 * position, and the host decides whether to confirm it.
 *
 * ### In a form
 *
 * Form-associated: inside a `<form>` an on switch submits `on` under its
 * `name` attribute and an off switch submits nothing at all — the native
 * checkbox contract — and `required` on the host makes an off switch
 * `valueMissing`. See `docs/components/using-components.md`.
 */
@customElement('aui-toggle')
export class Toggle extends LitElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  /** This element carries its own value in a form. See `form-association.ts`. */
  static readonly formAssociated = true;

  private readonly form = new FormAssociation(this, {
    formValue: () => (this.checked ? 'on' : null),
    empty: () => !this.checked,
    message: () => REQUIRED_MESSAGE,
    snapshot: () => this.checked,
    adopt: (value) => {
      this.checked = value === true || value === 'on';
    },
  });

  /** Whether the switch is on. */
  @property({ type: Boolean }) accessor checked = false;

  /** What this switch decides. Read as the control's name. */
  @property({ type: String }) accessor label = '';

  /** What the on position means, in a person's words. */
  @property({ type: String, attribute: 'on-label' }) accessor onLabel = 'On';

  /** What the off position means, in a person's words. */
  @property({ type: String, attribute: 'off-label' }) accessor offLabel = 'Off';

  /** One line of context under the label, when the two labels are not enough. */
  @property({ type: String }) accessor description = '';

  /** Whether the switch is out of action entirely. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  /** Whether the confirmed position can be inspected but not changed. */
  @property({ type: Boolean, attribute: 'readonly', reflect: true }) accessor readOnly = false;

  /** Which of the designed states to show. `ready` renders the switch. */
  @property({ type: String }) accessor state: StateKind = 'ready';

  private get stateKind(): StateKind {
    const supplied: StateKind = Object.hasOwn(STATE_COPY, this.state) ? this.state : 'error';
    const validReadyContract =
      typeof this.label === 'string' &&
      this.label.trim() !== '' &&
      typeof this.onLabel === 'string' &&
      this.onLabel.trim() !== '' &&
      typeof this.offLabel === 'string' &&
      this.offLabel.trim() !== '' &&
      typeof this.description === 'string';
    return supplied === 'ready' && !validReadyContract ? 'error' : supplied;
  }

  /** The browser resets this switch to the position it first rendered with. */
  formResetCallback(): void {
    this.form.reset();
  }

  /** A disabled fieldset or form disables the switch with it. */
  formDisabledCallback(disabled: boolean): void {
    this.form.disabledChanged(disabled);
  }

  /** Session restore and back/forward hand the last submitted position back. */
  formStateRestoreCallback(state: string | File | FormData): void {
    this.form.restore(state);
  }

  private requestToggle(): void {
    if (this.disabled || this.readOnly || this.stateKind !== 'ready') return;
    const requested = !this.checked;
    this.dispatchEvent(
      new CustomEvent('aui-toggle-change', {
        detail: { checked: requested, label: this.label },
        bubbles: true,
        composed: true,
      }),
    );
  }

  override render(): TemplateResult {
    // Model-generated props: an unrecognised state becomes `error` rather than
    // an unlabelled blank frame.
    const kind = this.stateKind;
    const copy = STATE_COPY[kind];
    const ready = kind === 'ready';
    // The two arrival states keep the switch's box (the reserved-size
    // contract, `docs/components/states.md`): the switch stays in the tree as
    // the spacer under `loading` -- hidden and inert -- and on screen under
    // `streaming`, DISABLED, because a press on a position "not known yet"
    // is the one thing that state must not accept. The other three states
    // hide it as before: an offline switch shows a position that may already
    // be wrong, and the copy says so.
    const arriving = kind === 'loading' || kind === 'streaming';
    const shown = ready || arriving;
    const position = this.checked ? this.onLabel : this.offLabel;

    // A native <button> already fires click for both Space and Enter, so
    // role="switch" needs no key handling of its own — a hand-rolled keydown
    // handler here is how the two keys drift apart.
    const control = html`<button
          type="button"
          class="switch"
          part="switch"
          role="switch"
          aria-checked=${String(this.checked)}
          aria-readonly=${this.readOnly ? 'true' : nothing}
          aria-describedby=${this.description ? 'toggle-description' : nothing}
          ?disabled=${this.disabled || arriving}
          ?hidden=${!shown}
          @click=${() => this.requestToggle()}
        >
          <span class="track" part="track" aria-hidden="true"><span class="thumb" part="thumb"></span></span>
          <span class="text">
            <span class="switch-label" part="label">${this.label}</span>
            <span class="position">${position}</span>
          </span>
        </button>
        <p class="description" part="description" id="toggle-description" ?hidden=${!shown || !this.description}>
          ${this.description}
        </p>`;

    const block = html`<div
          class="state"
          part="state"
          data-kind=${kind}
          role=${kind === 'error' ? 'alert' : 'status'}
          ?hidden=${ready}
        >
          ${renderStateBody(
          this,
          kind,
          copy.title,
          'detail' in copy ? copy.detail : undefined,
          'action' in copy ? copy.action : undefined,
          this.description ? SILHOUETTE_WITH_DESCRIPTION : SILHOUETTE,
        )}
        </div>`;

    // Two bindings rather than one `html\`${control}${block}\``: a template
    // that OPENS with a binding starts with lit-html's node marker, the one
    // position happy-dom mis-parses (see `renderSurface`).
    return html`
      <div class="root" part="root">
        ${arriving ? renderArrivingLayout(kind, control, block, true) : control}
        ${arriving ? nothing : block}
      </div>
    `;
  }
}

export const ToggleEntry = defineComponent({
  name: 'Toggle',
  tagName: 'aui-toggle',
  description:
    'Ask one either/or question and let a person propose an answer with a single press. ' +
    'The checked position is host-controlled: each press reports the opposite position without ' +
    'changing it locally, and the host confirms or rejects that proposal. Use it when ' +
    'the answer has exactly two positions and both deserve a name — "broad context" against ' +
    '"only actionable items". Give onLabel and offLabel the words a person would use, not ' +
    '"true" and "false". It captures a PREFERENCE, never an approval: anything a person must ' +
    'approve before it happens belongs in an ActionCard, whose confirm and decline controls ' +
    'are the host application\'s own projected children. ' +
    'Form-associated: inside a form an on switch submits on under the element name attribute ' +
    'and an off switch submits nothing at all.',
  props: z.object({
    label: limitedText()
      .trim()
      .min(1)
      .max(MAX_LABEL_LENGTH)
      .describe('What this switch decides, e.g. "Briefing depth".'),
    checked: z.boolean().describe('Whether the switch is on.'),
    onLabel: limitedText()
      .trim()
      .min(1)
      .max(MAX_POSITION_LABEL_LENGTH)
      .optional()
      .describe('What the on position means, in a person"s words. Defaults to "On".'),
    offLabel: limitedText()
      .trim()
      .min(1)
      .max(MAX_POSITION_LABEL_LENGTH)
      .optional()
      .describe('What the off position means, in a person"s words. Defaults to "Off".'),
    description: limitedText()
      .max(MAX_DESCRIPTION_LENGTH)
      .optional()
      .describe('One line of context under the label, when the two position labels are not enough.'),
    disabled: z.boolean().optional().describe('Whether the switch is out of action entirely.'),
    readOnly: z
      .boolean()
      .optional()
      .describe('Whether the confirmed position can be inspected but not changed.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the setting can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'checked', kind: 'boolean' },
    { name: 'onLabel', kind: 'string' },
    { name: 'offLabel', kind: 'string' },
    { name: 'description', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'readOnly', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    ToggleChange: {
      browserName: 'aui-toggle-change',
      description: 'Report the position requested by a person without mutating host-controlled state.',
      detail: z.object({
        checked: z.boolean().describe('The position the switch was left in.'),
        label: z.string().describe('The label of the switch that changed.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'switch', 'track', 'thumb', 'label', 'description', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'How much should the briefing carry?',
      checked: true,
      onLabel: 'Broad context',
      offLabel: 'Only actionable items',
      description: 'Broad context includes background you did not ask for but may need.',
      disabled: false,
      readOnly: false,
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-toggle
      .checked=${props.checked === true}
      label=${String(props.label ?? '')}
      on-label=${String(props.onLabel ?? 'On')}
      off-label=${String(props.offLabel ?? 'Off')}
      description=${String(props.description ?? '')}
      ?disabled=${props.disabled === true}
      ?readonly=${props.readOnly === true}
      state=${String(props.state ?? 'ready')}
      @aui-toggle-change=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-toggle>
  `,
});

registerComponent(ToggleEntry);
