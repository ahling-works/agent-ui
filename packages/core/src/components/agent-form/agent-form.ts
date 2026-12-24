import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './agent-form.css?inline';

const STATE_COPY = {
  loading: { title: 'Loading this form' },
  streaming: {
    title: 'This form is still being prepared',
    detail: 'Fields may change as more context arrives.',
  },
  empty: {
    title: 'No information requested',
    detail: 'This form arrived without any fields to complete.',
    action: 'Return to the previous step',
  },
  error: {
    title: 'Could not show this form',
    detail: 'The form needs a label and readable validation messages.',
    action: 'Review the form definition',
  },
  offline: {
    title: 'Showing the last form received',
    detail: 'The connection dropped, so submission is unavailable.',
    action: 'Reconnect to continue',
  },
  ready: { title: 'Form' },
} as const satisfies SurfaceStateCopy;

function validErrors(errors: readonly string[]): boolean {
  return Array.isArray(errors) && errors.every((error) => typeof error === 'string' && error.trim() !== '');
}

/**
 * A host-controlled form shell for projected fields.
 *
 * AgentForm owns only the form landmark, explanatory and validation copy, and
 * submit/cancel intent. It never invents fields from a schema, serializes the
 * slot, runs a network request, or changes host state. Slotted controls remain
 * the host's controls and keep their identity, values, events, and framework
 * bindings.
 */
@customElement('aui-agent-form')
export class AgentForm extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Concise task name used as the form's accessible label. */
  @property({ type: String }) accessor label = '';

  /** Supporting instructions shown before the projected fields. */
  @property({ type: String }) accessor description = '';

  /** Host-produced, human-readable validation messages. An empty array is valid. */
  @property({ type: Array, attribute: 'validation-errors' }) accessor validationErrors: readonly string[] = [];

  /** Whether the host is currently processing a prior submit request. */
  @property({ type: Boolean, reflect: true }) accessor submitting = false;

  /** Label for the submit control. */
  @property({ type: String, attribute: 'submit-label' }) accessor submitLabel = 'Submit';

  /** Label for the optional cancel control. */
  @property({ type: String, attribute: 'cancel-label' }) accessor cancelLabel = 'Cancel';

  /** Whether the host offers a cancel path. */
  @property({ type: Boolean, attribute: 'show-cancel' }) accessor showCancel = false;
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (
      this.label.trim() === '' ||
      this.submitLabel.trim() === '' ||
      (this.showCancel && this.cancelLabel.trim() === '') ||
      !validErrors(this.validationErrors)
    ) {
      return 'error';
    }
    return supplied;
  }

  private requestSubmit(event: SubmitEvent): void {
    event.preventDefault();
    if (this.stateKind !== 'ready' || this.submitting || this.validationErrors.length > 0) return;
    this.dispatchEvent(
      new CustomEvent('aui-agent-form-submit-requested', {
        detail: { intent: 'submit' },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private requestCancel(): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-agent-form-cancel-requested', {
        detail: { intent: 'cancel' },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private localizedStateCopy(kind: SurfaceState) {
    const copy = AgentForm.stateCopy[kind];
    const context = getLocaleContext(this);
    return {
      title: formatMessage(context, `agentForm.state.${kind}.title`, copy.title),
      ...(copy.detail !== undefined
        ? { detail: formatMessage(context, `agentForm.state.${kind}.detail`, copy.detail) }
        : {}),
      ...(copy.action !== undefined
        ? { action: formatMessage(context, `agentForm.state.${kind}.action`, copy.action) }
        : {}),
    };
  }

  protected override renderStateBlock(kind: SurfaceState = this.stateKind): TemplateResult {
    const copy = this.localizedStateCopy(kind);
    return html`<div class="state" part="state" data-kind=${kind}>
      ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail !== undefined ? copy.detail : undefined,
          copy.action !== undefined ? copy.action : undefined,
        )}
    </div>`;
  }

  private renderNotice(kind: SurfaceState): TemplateResult | typeof nothing {
    if (kind !== 'loading' && kind !== 'streaming' && kind !== 'offline') return nothing;
    const copy = this.localizedStateCopy(kind);
    return html`
      <div class="state state-notice" part="state" data-kind=${kind}>
        ${this.renderStateBody(
          kind,
          copy.title,
          copy.detail ? copy.detail : undefined,
        )}
      </div>
    `;
  }

  private renderForm(kind: SurfaceState = 'ready'): TemplateResult {
    const interactive = kind === 'ready';
    const fieldsBlocked = !interactive || this.submitting;
    const describedBy = [
      this.description.trim() ? 'agent-form-description' : '',
      this.validationErrors.length > 0 ? 'agent-form-errors' : '',
    ].filter(Boolean).join(' ');
    const blocked = !interactive || this.submitting || this.validationErrors.length > 0;
    const context = getLocaleContext(this);
    const submitLabel = this.submitLabel === 'Submit'
      ? formatMessage(context, 'agentForm.submit', 'Submit')
      : this.submitLabel;
    const cancelLabel = this.cancelLabel === 'Cancel'
      ? formatMessage(context, 'agentForm.cancel', 'Cancel')
      : this.cancelLabel;

    return html`
      <form
        class="root"
        part="root"
        novalidate
        aria-labelledby="agent-form-label"
        aria-describedby=${describedBy || nothing}
        aria-busy=${this.submitting || kind === 'loading' || kind === 'streaming' ? 'true' : nothing}
        @submit=${(event: SubmitEvent) => this.requestSubmit(event)}
      >
        <header class="heading" part="heading">
          <h2 id="agent-form-label" class="label" part="label">${this.label}</h2>
          ${this.renderNotice(kind)}
        </header>
        ${this.description.trim()
          ? html`<p id="agent-form-description" class="description" part="description">${this.description}</p>`
          : nothing}
        <div
          id="agent-form-errors"
          class="validation"
          part="validation"
          role="alert"
          ?hidden=${this.validationErrors.length === 0}
        >
          <span class="validation-title">${formatMessage(context, 'agentForm.validationTitle', 'Review the highlighted information')}</span>
          <ul>
            ${this.validationErrors.map((error) => html`<li>${error}</li>`)}
          </ul>
        </div>
        <div
          class="fields"
          part="fields"
          ?inert=${fieldsBlocked}
          aria-disabled=${fieldsBlocked ? 'true' : nothing}
        ><slot></slot></div>
        <footer class="actions" part="actions">
          ${this.showCancel
            ? html`<button type="button" class="cancel" part="cancel" ?disabled=${!interactive} @click=${this.requestCancel}>
                ${cancelLabel}
              </button>`
            : nothing}
          <button
            type="submit"
            class="submit"
            part="submit"
            ?disabled=${blocked}
            aria-describedby=${this.validationErrors.length > 0 ? 'agent-form-errors' : nothing}
          >
            ${this.submitting ? formatMessage(context, 'agentForm.submitting', 'Submitting…') : submitLabel}
          </button>
        </footer>
      </form>
    `;
  }

  /**
   * The form's name, then the cancel and submit controls under it.
   *
   * Two bars rather than a panel the height of the projected fields: this
   * silhouette is only ever drawn inside `.state-notice`, a chip pinned to the
   * heading's trailing corner at 55% of the form's width, and the fields
   * themselves stay on screen behind it — inert, but present.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span>`;
  }

  protected override renderReady(): TemplateResult {
    return this.renderForm();
  }

  override render(): TemplateResult {
    const kind = this.stateKind;
    if (kind === 'ready' || kind === 'loading' || kind === 'streaming' || kind === 'offline') {
      return this.renderSurface(this.renderForm(kind));
    }
    return this.renderSurface(this.renderStateBlock(kind));
  }
}

export const AgentFormEntry = defineComponent({
  name: 'AgentForm',
  tagName: 'aui-agent-form',
  description:
    'Wrap host-owned fields in a native form landmark with a label, instructions, validation summary, and conventional submit/cancel controls. AgentForm reports intent only: it does not generate fields from a schema, serialize projected controls, validate, persist, navigate, or perform side effects. The host keeps every field controlled, supplies validationErrors, and decides how to respond to each request.',
  props: z.object({
    label: z.string().describe('Concise name of the task, used as the form landmark label.'),
    description: z.string().optional().describe('Instructions shown before the projected fields.'),
    validationErrors: z
      .array(z.string())
      .optional()
      .describe('Host-produced validation messages. Any message blocks submit until the host removes it.'),
    submitting: z
      .boolean()
      .optional()
      .describe('Whether the host is processing a prior submit request. Disables repeated submission.'),
    submitLabel: z.string().optional().describe('Label for the submit control. Defaults to "Submit".'),
    cancelLabel: z.string().optional().describe('Label for the cancel control. Defaults to "Cancel".'),
    showCancel: z.boolean().optional().describe('Whether to offer the host-controlled cancel path.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Loading, streaming, and offline retain the known form.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'description', kind: 'string' },
    { name: 'validationErrors', kind: 'json' },
    { name: 'submitting', kind: 'boolean' },
    { name: 'submitLabel', kind: 'string' },
    { name: 'cancelLabel', kind: 'string' },
    { name: 'showCancel', kind: 'boolean' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    SubmitRequested: {
      browserName: 'aui-agent-form-submit-requested',
      description: 'Report a valid native submit request without serializing fields or performing a side effect.',
      detail: z.object({ intent: z.literal('submit').describe('Stable submit intent discriminator.') }),
    },
    CancelRequested: {
      browserName: 'aui-agent-form-cancel-requested',
      description: 'Report that a person asked the host to cancel this form.',
      detail: z.object({ intent: z.literal('cancel').describe('Stable cancel intent discriminator.') }),
    },
  },
  acceptsChildren: true,
  parts: ['root', 'heading', 'label', 'description', 'validation', 'fields', 'actions', 'cancel', 'submit', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Approve the customer handoff',
      description: 'Confirm the owner and add any context the next team needs.',
      validationErrors: ['Choose an owner before submitting.'],
      submitting: false,
      submitLabel: 'Request approval',
      cancelLabel: 'Keep editing',
      showCancel: true,
      state: 'ready',
    },
  },
  render: ({ props, children, dispatch }) => html`
    <aui-agent-form
      label=${String(props.label ?? '')}
      description=${String(props.description ?? '')}
      .validationErrors=${(props.validationErrors as string[]) ?? []}
      .submitting=${props.submitting === true}
      submit-label=${String(props.submitLabel ?? 'Submit')}
      cancel-label=${String(props.cancelLabel ?? 'Cancel')}
      .showCancel=${props.showCancel === true}
      state=${String(props.state ?? 'ready')}
      @aui-agent-form-submit-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
      @aui-agent-form-cancel-requested=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    >${children('children')}</aui-agent-form>
  `,
});

registerComponent(AgentFormEntry);
