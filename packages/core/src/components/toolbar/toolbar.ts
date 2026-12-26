import { css, html, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent } from '@ahling_dev/agent-ui-core';
import { Button } from '@ahling_dev/agent-ui-core/components/button';
import * as z from 'zod';
import { RovingTabindexController, type RovingOrientation } from '../../controllers/roving-tabindex-controller.js';
import { renderArrivingLayout, SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import { SURFACE_STATES } from '../../states.js';
import styles from './toolbar.css?inline';

const STATE_COPY = {
  ready: { title: 'Toolbar' },
  loading: { title: 'Loading actions' },
  streaming: { title: 'More actions are arriving' },
  empty: { title: 'No actions available', action: 'Add an action' },
  error: { title: 'Could not load actions', action: 'Retry' },
  offline: { title: 'Actions are unavailable offline', action: 'Reconnect' },
} as const satisfies SurfaceStateCopy;

const availabilityListeners = new WeakMap<Toolbar, () => void>();

@customElement('aui-toolbar')
export class Toolbar extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  @property({ type: String }) accessor label: string | null = '';
  @property({ type: String, reflect: true }) accessor orientation: RovingOrientation = 'horizontal';

  private readonly navigation = {
    horizontal: new RovingTabindexController(this, { orientation: 'horizontal' }),
    vertical: new RovingTabindexController(this, { orientation: 'vertical' }),
  };
  private readonly managed = new Set<Button>();
  private readonly observer = new MutationObserver(() => this.syncButtons());
  private active: HTMLElement | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    this.observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['busy', 'disabled', 'hidden', 'state'],
    });
    const onItemAvailability = (): void => {
      this.syncButtons();
    };
    availabilityListeners.set(this, onItemAvailability);
    this.addEventListener('aui-toolbar-item-availability', onItemAvailability);
    this.syncButtons();
  }

  override disconnectedCallback(): void {
    const onItemAvailability = availabilityListeners.get(this);
    if (onItemAvailability) {
      this.removeEventListener('aui-toolbar-item-availability', onItemAvailability);
      availabilityListeners.delete(this);
    }
    this.observer.disconnect();
    this.restoreDeparted([]);
    this.active = undefined;
    super.disconnectedCallback();
  }

  private restoreDeparted(buttons: readonly Button[]): void {
    for (const button of this.managed) {
      if (buttons.includes(button)) continue;
      button.setToolbarTabStop(this, null);
      this.managed.delete(button);
    }
  }

  private readonly syncButtons = (): Button[] => {
    if (!this.isConnected) return [];
    const buttons = Array.from(this.children).filter((item): item is Button => item instanceof Button);
    this.restoreDeparted(buttons);
    const enabled = buttons.filter((button) => !button.hidden && button.canActivate);
    if (!(this.active instanceof Button) || !enabled.includes(this.active)) this.active = enabled.at(0);
    for (const button of buttons) {
      this.managed.add(button);
      button.setToolbarTabStop(this, button === this.active);
    }
    return enabled;
  };

  private directButton(event: Event) {
    return event.composedPath().find((item): item is Button =>
      item instanceof Button && item.parentElement === this,
    );
  }

  private readonly onFocusIn = (event: FocusEvent): void => {
    const button = this.directButton(event);
    if (!button) return;
    this.active = button;
    this.syncButtons();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const button = this.directButton(event);
    if (!button) return;
    const enabled = this.syncButtons();
    const index = enabled.indexOf(button);
    const navigation = this.orientation === 'vertical' ? this.navigation.vertical : this.navigation.horizontal;
    const target = navigation.targetFor(event, Math.max(0, index), enabled.length);
    if (target === null) return;
    const isBoundaryKey = event.key === 'Home' || event.key === 'End';
    const next = index < 0 && !isBoundaryKey ? this.active : enabled.at(target);
    next?.focus();
  };

  protected override renderReady(): TemplateResult {
    const label = this.label?.trim() ?? '';
    return html`<div class="root" part="root" role="toolbar"
      aria-label=${label.length > 0 ? label : 'Toolbar'}
      aria-orientation=${this.orientation === 'vertical' ? 'vertical' : 'horizontal'}
      @focusin=${this.onFocusIn} @keydown=${this.onKeyDown}
    ><slot @slotchange=${this.syncButtons}></slot></div>`;
  }

  /** With nothing to keep the size of, the state stands alone. */
  protected override get reservesReadyBox(): boolean {
    return this.childElementCount > 0;
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-block"></span><span class="sk-block"></span></span>`;
  }

  protected override renderStreaming(): TemplateResult {
    return renderArrivingLayout('streaming', this.renderReady(), this.renderStateBlock('streaming'));
  }
}

export const ToolbarEntry = defineComponent({
  name: 'Toolbar',
  tagName: 'aui-toolbar',
  description: 'Group related Button actions in a wrapping row or vertical rail with one Tab stop. Move among available buttons with the arrows on that axis, Home, and End. Place text inputs and selects beside the toolbar so they keep their own keyboard controls.',
  props: z.object({
    label: z.string().trim().min(1).describe('Accessible name for this action group, such as Formatting.'),
    orientation: z.enum(['horizontal', 'vertical']).optional().describe('Arrange actions across a row or down a rail. Defaults to horizontal.'),
    state: z.enum(SURFACE_STATES).describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' }, { name: 'orientation', kind: 'string' }, { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  slots: [],
  parts: ['root', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: { props: { label: 'Formatting', orientation: 'horizontal', state: 'ready' } },
  render: ({ props, children }) => html`<aui-toolbar .label=${props.label}
    .orientation=${props.orientation ?? 'horizontal'} .state=${props.state}>${children('children')}</aui-toolbar>`,
});

registerComponent(ToolbarEntry);
