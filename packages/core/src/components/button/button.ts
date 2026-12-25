import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { defineComponent, hasAriaLabel, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { createButtonIcon } from './button-icon.js';
import styles from './button.css?inline';

/** Native button modes this component can safely expose. */
export const BUTTON_TYPES = ['button', 'submit'] as const;
export type ButtonType = (typeof BUTTON_TYPES)[number];
export const BUTTON_ICON_PLACEMENTS = ['start', 'end'] as const;
export type ButtonIconPlacement = (typeof BUTTON_ICON_PLACEMENTS)[number];

const MAX_ACCESSIBLE_LABEL_LENGTH = 300;
const MAX_CONTROLS_LENGTH = 256;
const ID_REFERENCE_LIST = /^[A-Za-z][\w:.-]*(?:\s+[A-Za-z][\w:.-]*)*$/;
const lastCanActivate = new WeakMap<Button, boolean>();

const STATE_COPY = {
  loading: { title: 'Loading this control' },
  streaming: {
    title: 'This control is still arriving',
    detail: 'What it does is not settled yet.',
  },
  empty: {
    title: 'No action to offer here',
    detail: 'Nothing on this surface has a next step attached to it.',
    action: 'Ask for a next step',
  },
  error: {
    title: 'Could not show this control',
    detail: 'It arrived with no words on it, so what it would do is unknown.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact before this control could be used',
    detail: 'It works again once the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Action' },
} as const satisfies SurfaceStateCopy;

/**
 * One labelled control that starts one action.
 *
 * **It is NOT an approval gate.** A button reports that a person pressed it;
 * nothing it emits authorises anything on its own. A control a person must
 * approve before something happens belongs in `aui-action-card`, whose
 * confirm and decline controls are projected light-DOM children of the host
 * app, so a blocked or failed custom element cannot take the consent control
 * down with it (this repo's issue #18). A CALLER may legitimately pass an
 * approval word as the label — the host owns that decision and the gate
 * around it; what this component must never do is ship approval words as a
 * default or an example.
 *
 * ### Why one component rather than forty
 *
 * Measured 2026-08-18 in `wagonworks-installer`: ~40 Razor files, 190+ raw
 * `<button>` elements, 29 stylesheets, and not one shared class between them.
 * The two things those files actually vary are emphasis and scale, and both
 * are here as attribute recipes (`:host([variant='...'])`, `:host([size='...'])`)
 * rather than as separate components. Colour is a third axis that costs
 * nothing: `tone` sets `data-palette`, every rule in the stylesheet resolves
 * to a `--aui-palette-*` role, and five colourways come free from styling
 * written once.
 *
 * Takes data and tokens only — no transport, no host handle, no protocol
 * vocabulary (P1). It reports activation by default; `type="submit"` opts into
 * the nearest form's native validation and submit-event pipeline.
 *
 * ### Why intrinsic sizing is enforced on `.root` and not on `:host`
 *
 * `inline-flex` alone does not keep a button button-sized. A host that is a
 * FLEX ITEM has its display blockified — `inline-flex` becomes `flex` — and a
 * parent with the default `align-items: normal` then stretches it on the cross
 * axis. Measured on the built docs page, where the example sits inside
 * `aui-surface-shell` (`display: flex; column`): the host computed
 * `display: flex` at `width: 782px`, and `.root`'s `inline-size: 100%` filled
 * it. The audit read that as a declared full-width default; the width was
 * never declared, it was inherited from the parent's stretch.
 *
 * An earlier version of this note justified fixing `.root` by claiming
 * `inline-size: fit-content` on the host "does not defend against it ...
 * because a flex item's cross size stretches whenever it is content-based
 * rather than definite". **That rule is not the rule, and the claim is
 * false.** CSS Flexbox 1 § 8.3 conditions the stretch on the computed cross
 * size property, verbatim: "If the cross size property of the flex item
 * computes to auto, and neither of the cross-axis margins are auto, the flex
 * item is stretched." `fit-content` is not `auto`, so it suppresses the
 * stretch — and it measurably does. Re-measured in Chromium against a 782px
 * `display: flex; flex-direction: column` parent, host width by
 * `getBoundingClientRect()`:
 *
 * | host declares | host width |
 * | --- | --- |
 * | `display: inline-flex` only (control) | 782px |
 * | `+ inline-size: fit-content` | 64.39px |
 * | `+ align-self: start` | 64.39px |
 *
 * So the reason to fix `.root` is not that the host CANNOT be sized. It is
 * that the host cannot HOLD that size against the page it lands on. A `:host`
 * rule is a shadow-tree declaration, and CSS Cascade sorts encapsulation
 * context ahead of specificity: "when comparing two declarations that are
 * sourced from different encapsulation contexts, then for normal rules the
 * declaration from the outer context wins". Any `aui-button { inline-size:
 * ... }` a consumer writes therefore beats `:host`, the cross size computes to
 * `auto` again, and the full-width stretch comes straight back. This repo
 * ships its own instance of exactly that rule —
 * `docs-site/styles/docs.css` sets `inline-size: auto` on
 * `.masthead aui-button, .hero-actions aui-button` — and measured with the
 * real selector, a host declaring `inline-size: fit-content` inside a 782px
 * `.masthead` column reads **64.39px without that rule and 782px with it**.
 *
 * `.root` is behind the shadow boundary, so no consumer stylesheet can reach
 * it at all: it stops claiming its host's full width and draws at its content
 * size wherever the host happens to land. `block` is the opt-in for the
 * full-width case a mobile action bar wants, so that behaviour stays available
 * and named rather than arriving by accident — a reflected property, not a
 * bare attribute recipe.
 *
 * What is NOT claimed: why the earlier host-level experiment recorded 782px.
 * The consumer-document override above reproduces that number exactly and is
 * the most likely explanation, but the original run was not recorded in enough
 * detail to confirm it, so it is left as unresolved rather than asserted.
 */
@customElement('aui-button')
export class Button extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** The words on the button. Read as the control's accessible name. */
  @property({ type: String }) accessor label = '';

  /** An explicit name for the inner native button. The fallback label remains mandatory. */
  @property({ type: String }) accessor accessibleLabel = '';

  /** Controlled static SVG geometry. Invalid markup leaves the labelled action usable. */
  @property({ attribute: false }) accessor iconSvg = '';

  /** Hide the visible label when the host supplies a valid icon. */
  @property({ attribute: false }) accessor iconOnly = false;

  /** Which side of the visible label holds the decorative icon. */
  @property({ type: String }) accessor iconPlacement: ButtonIconPlacement = 'start';

  /** Toggle state. Null omits aria-pressed; false remains an explicit unpressed state. */
  @property({ attribute: false }) accessor pressed: boolean | null = null;

  /** Disclosure state. Null omits aria-expanded; false remains explicitly collapsed. */
  @property({ attribute: false }) accessor expanded: boolean | null = null;

  /** Space-separated IDs of content this button expands or collapses. */
  @property({ type: String }) accessor controls = '';

  /** Whether activation leaves the native host for the person's browser. */
  @property({ type: Boolean }) accessor opensInBrowser = false;

  /** How much emphasis this control carries against the surface around it. */
  @property({ type: String, reflect: true }) accessor variant: 'solid' | 'outline' | 'ghost' =
    'solid';

  /** How large the control is, on the shared 32/40/48 ladder. */
  @property({ type: String, reflect: true }) accessor size: 'sm' | 'md' | 'lg' = 'md';

  /**
   * Whether the control fills the inline axis of whatever contains it.
   *
   * The opt-in half of the intrinsic-sizing default. `.root` draws at its
   * content size wherever the host lands, so a full-width control — the mobile
   * action bar, the dialog footer on a narrow viewport — has to be ASKED for.
   * Reflected because `:host([block])` is the recipe that implements it, and a
   * recipe with no property behind it is a shape only raw HTML can reach:
   * untyped, absent from the schema A2UI validates against, and invisible to
   * anyone reading the catalog for what this component can do.
   */
  @property({ type: Boolean, reflect: true }) accessor block = false;

  /** Which colour role the control speaks in. */
  @property({ type: String, reflect: true }) accessor tone:
    | 'neutral'
    | 'primary'
    | 'success'
    | 'warning'
    | 'danger' = 'neutral';

  /** Whether the control cannot be used at all. */
  @property({ type: Boolean, reflect: true }) accessor disabled = false;

  @state() private accessor toolbarTabStop = true;
  private toolbarOwner: HTMLElement | undefined;

  /** Whether the action this control started is still running. */
  @property({ type: Boolean, reflect: true }) accessor busy = false;

  /** Whether this control only reports activation or also submits its nearest form. */
  @property({ type: String, reflect: true }) accessor type: ButtonType = 'button';

  /**
   * A control with no words is a control nobody can name.
   *
   * Model-generated props will eventually arrive with an empty label, and the
   * honest answer is the error state — which says what is missing — rather
   * than a coloured rectangle that is invisible to a screen reader and looks
   * deliberate to everyone else.
   */
  protected override get stateKind(): SurfaceState {
    const kind = super.stateKind;
    if (
      typeof this.label !== 'string' ||
      this.label.trim() === '' ||
      typeof this.accessibleLabel !== 'string' ||
      this.accessibleLabel.length > MAX_ACCESSIBLE_LABEL_LENGTH ||
      !BUTTON_ICON_PLACEMENTS.includes(this.iconPlacement) ||
      ![null, true, false].includes(this.pressed) ||
      ![null, true, false].includes(this.expanded) ||
      typeof this.controls !== 'string' ||
      this.controls.length > MAX_CONTROLS_LENGTH ||
      (this.controls !== '' && !ID_REFERENCE_LIST.test(this.controls.trim()))
    ) return 'error';
    return kind;
  }

  /**
   * The error state above says the control has no words on it. It cannot say
   * that the `label` binding resolved to an empty string, which is the part a
   * developer can fix. An `aria-label` on the host is a legitimate name, so it
   * is not a defect.
   */
  protected override reportCompositionDefects(): void {
    if (this.label.trim() === '' && !hasAriaLabel(this)) {
      warnDev(
        this,
        'no-accessible-name',
        'is ready with an empty label and no aria-label on the host, so nothing ' +
          'names the action it starts. The error state is rendered instead.',
      );
    }
  }

  override willUpdate(): void {
    if (!BUTTON_TYPES.includes(this.type)) this.type = 'button';

    // `data-palette` rather than one `:host([tone='...'])` rule per tone:
    // root.css maps the attribute to the eight --aui-palette-* roles and
    // custom properties inherit through every shadow boundary below it, so
    // this stylesheet is authored once and never learns which palette it got.
    //
    // `neutral` deliberately has no [data-palette] block in root.css — the
    // neutral values ARE the base rule, so the attribute matches nothing and
    // the roles resolve to the inherited defaults, which is the intended
    // fallback (see tools/guards/palette-contract.test.ts).
    this.setAttribute('data-palette', this.tone);
    const canActivate = this.canActivate;
    const previousCanActivate = lastCanActivate.get(this);
    if (
      previousCanActivate !== undefined &&
      previousCanActivate !== canActivate &&
      this.toolbarOwner
    ) {
      this.dispatchEvent(new CustomEvent('aui-toolbar-item-availability', { bubbles: true }));
    }
    lastCanActivate.set(this, canActivate);
  }

  override focus(options?: FocusOptions): void {
    if (this.disabled) return;
    this.renderRoot.querySelector<HTMLButtonElement>('[part~="root"]')?.focus(options);
  }

  /** Set or release the internal Tab stop for a toolbar that owns this button. */
  setToolbarTabStop(owner: HTMLElement, tabStop: boolean | null): void {
    if (tabStop === null) {
      if (this.toolbarOwner !== owner) return;
      this.toolbarOwner = undefined;
      this.toolbarTabStop = true;
      return;
    }
    this.toolbarOwner = owner;
    this.toolbarTabStop = tabStop;
  }

  /** Whether an activation can run in the current state. */
  get canActivate(): boolean {
    return !this.disabled && !this.busy && this.stateKind === 'ready';
  }

  private activate(event: MouseEvent): void {
    // A busy control keeps its name and its place in the tab order rather than
    // becoming `disabled`: disabling it here would move focus somewhere else
    // mid-wait and take away the only thing explaining why nothing is
    // happening. So a second press is dropped here instead.
    // Nor while the control is still arriving: `reservesReadyBox` keeps the
    // real button in the tree under `streaming`, focusable and named, and a
    // press on a control whose meaning "is not settled yet" is dropped the
    // same way a busy one's is.
    if (!this.canActivate) return;
    this.dispatchEvent(
      new CustomEvent('aui-button-activated', {
        detail: { label: this.label },
        bubbles: true,
        composed: true,
      }),
    );

    if (this.type === 'submit') {
      const form = this.closest('form');
      queueMicrotask(() => {
        // Match a native button's default action: a host can still cancel the
        // composed click before submission, and requestSubmit preserves the
        // form's native constraint-validation and submit-event pipeline.
        if (!event.defaultPrevented) form?.requestSubmit();
      });
    }
  }

  /**
   * A button-shaped block. Three lines of text would stand in for a paragraph
   * this component never draws, and would be three times the height of the
   * control they are holding a place for. Its size is the control's own:
   * `reservesReadyBox` lays it over the real button, so it is the button's
   * height and width at every size and every --aui-density, with only the
   * corner radius left for `button.css` to state.
   */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-block"></span>`;
  }

  /**
   * The arrival states keep the control's box: a toolbar whose button grew
   * 54px while loading would move every control beside it. The real button
   * is the spacer under `loading` (hidden and inert) and stays on screen
   * under `streaming`, where it reports `aria-busy` and drops a press
   * (`activate`) — the same shape as `busy`, because it is the same fact.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  protected override renderReady(): TemplateResult {
    const icon = createButtonIcon(this.iconSvg);
    const hideLabel = this.iconOnly && icon !== null;
    const iconTemplate = html`<span
      class="icon"
      part="icon"
      aria-hidden="true"
      ?hidden=${icon === null}
    >${icon ?? nothing}</span>`;
    const accessibleName = this.accessibleLabel.trim() || this.label;
    const controls = this.controls.trim() || nothing;
    const browserDescription = this.opensInBrowser ? 'button-browser-disclosure' : nothing;
    // A native <button> already fires click for both Space and Enter, so no
    // key handling of its own — a hand-rolled keydown handler is how the two
    // keys drift apart.
    return html`
      <button
        class="root"
        part="root"
        ?data-icon-only=${hideLabel}
        .type=${this.type}
        ?disabled=${this.disabled}
        tabindex=${this.toolbarTabStop ? nothing : '-1'}
        aria-label=${accessibleName}
        aria-busy=${this.busy || this.stateKind === 'streaming' ? 'true' : nothing}
        aria-pressed=${this.pressed === null ? nothing : String(this.pressed)}
        aria-expanded=${this.expanded === null ? nothing : String(this.expanded)}
        aria-controls=${controls}
        aria-describedby=${browserDescription}
        @click=${(event: MouseEvent) => this.activate(event)}
      >
        ${this.iconPlacement === 'start' ? iconTemplate : nothing}
        <span class="label" part="label" ?hidden=${hideLabel}>${this.label}</span>
        ${this.iconPlacement === 'end' ? iconTemplate : nothing}
        ${this.opensInBrowser
          ? html`<span id="button-browser-disclosure" class="visually-hidden">Opens in your browser</span>`
          : nothing}
      </button>
    `;
  }
}

export const ButtonEntry = defineComponent({
  name: 'Button',
  tagName: 'aui-button',
  description:
    'Start one action from one labelled control. Label it with the action itself — "Save", ' +
    '"Open the report" — never "OK", which describes the dialog and not the outcome. Reach ' +
    'for variant to say how much emphasis the action carries, size to fit the surface, and ' +
    'tone to say what KIND of action it is; something destructive takes tone "danger". Set ' +
    'busy while the action runs so the label survives the wait. Set type to "submit" only ' +
    'when this action should submit the nearest form; it defaults to an inert native button. ' +
    'A step a person must agree to before it happens belongs in an ActionCard, ' +
    'whose controls the host application owns.',
  props: z.object({
    label: z
      .string()
      .describe('The words on the button, naming the action it starts, e.g. "Save".'),
    accessibleLabel: limitedText()
      .trim()
      .max(MAX_ACCESSIBLE_LABEL_LENGTH)
      .optional()
      .describe('An optional explicit accessible name for the inner native button. The visible label remains required.'),
    iconPlacement: z
      .enum(BUTTON_ICON_PLACEMENTS)
      .optional()
      .describe('Whether controlled rich icon content appears before ("start") or after ("end") the visible label. Defaults to "start".'),
    pressed: z
      .boolean()
      .nullable()
      .optional()
      .describe('Controlled toggle state announced by the inner native button. Null or omission means this is not a toggle.'),
    expanded: z
      .boolean()
      .nullable()
      .optional()
      .describe('Controlled disclosure state announced by the inner native button. Null or omission means it does not disclose content.'),
    controls: limitedText()
      .trim()
      .max(MAX_CONTROLS_LENGTH)
      .regex(ID_REFERENCE_LIST)
      .optional()
      .describe('Space-separated element IDs for content this button expands or collapses.'),
    opensInBrowser: z
      .boolean()
      .optional()
      .describe('Whether activation leaves the native host for the person\'s browser. Adds a spoken disclosure without changing the action name.'),
    variant: z
      .enum(['solid', 'outline', 'ghost'])
      .optional()
      .describe(
        'How much emphasis this control carries: "solid" for the one primary action on a ' +
          'surface, "outline" for a secondary one, "ghost" for a tertiary one in dense chrome. ' +
          'Defaults to "solid".',
      ),
    size: z
      .enum(['sm', 'md', 'lg'])
      .optional()
      .describe('How large the control is: "sm", "md" or "lg". Defaults to "md".'),
    block: z
      .boolean()
      .optional()
      .describe(
        'Whether the control fills the inline axis of what contains it. The control draws at ' +
          'its content size by default; set this for the full-width case a mobile action bar ' +
          'wants. Defaults to false.',
      ),
    tone: z
      .enum(['neutral', 'primary', 'success', 'warning', 'danger'])
      .optional()
      .describe(
        'Which colour role the control speaks in. Use "danger" for an action that destroys ' +
          'something or cannot be undone. Defaults to "neutral".',
      ),
    disabled: z
      .boolean()
      .optional()
      .describe('Whether the control cannot be used at all. Defaults to false.'),
    busy: z
      .boolean()
      .optional()
      .describe(
        'Whether the action this control started is still running. The label stays visible ' +
          'and the control stays focusable; further presses are ignored. Defaults to false.',
      ),
    type: z
      .enum(BUTTON_TYPES)
      .optional()
      .describe(
        'Native form behavior: "button" only reports activation; "submit" also submits the nearest form. Defaults to "button".',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once the control can be shown.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'accessibleLabel', kind: 'string' },
    { name: 'iconSvg', kind: 'string', description: 'Controlled-only static SVG icon (Blazor IconSvg). Accepts at most 8192 characters and 64 SVG shape elements with a positive viewBox, numeric geometry, none/currentColor paint and bounded paths. No scripts, links, nested controls, styles, external resources, text, transforms or event attributes. Invalid markup renders no icon. Not accepted or forwarded by A2UI.' },
    { name: 'iconOnly', kind: 'boolean', description: 'Controlled-only icon action. Requires a valid static icon. The label still names the button and remains visible if the icon is missing or invalid.' },
    { name: 'iconPlacement', kind: 'string' },
    { name: 'pressed', kind: 'boolean' },
    { name: 'expanded', kind: 'boolean' },
    { name: 'controls', kind: 'string' },
    { name: 'opensInBrowser', kind: 'boolean' },
    { name: 'variant', kind: 'string' },
    { name: 'size', kind: 'string' },
    { name: 'block', kind: 'boolean' },
    { name: 'tone', kind: 'string' },
    { name: 'disabled', kind: 'boolean' },
    { name: 'busy', kind: 'boolean' },
    { name: 'type', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Activated: {
      browserName: 'aui-button-activated',
      description: 'Report that a person pressed this control.',
      detail: z.object({
        label: z.string().describe('The label of the control that was pressed.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: ['root', 'icon', 'label', 'state', 'state-glyph', 'state-action'],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'Save',
      accessibleLabel: '',
      iconPlacement: 'start',
      pressed: null,
      expanded: null,
      opensInBrowser: false,
      variant: 'solid',
      size: 'md',
      block: false,
      tone: 'primary',
      disabled: false,
      busy: false,
      type: 'button',
      state: 'ready',
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-button
      label=${String(props.label ?? '')}
      accessibleLabel=${String(props.accessibleLabel ?? '')}
      iconPlacement=${String(props.iconPlacement ?? 'start')}
      .pressed=${typeof props.pressed === 'boolean' ? props.pressed : null}
      .expanded=${typeof props.expanded === 'boolean' ? props.expanded : null}
      controls=${String(props.controls ?? '')}
      ?opensInBrowser=${props.opensInBrowser === true}
      variant=${String(props.variant ?? 'solid')}
      size=${String(props.size ?? 'md')}
      ?block=${props.block === true}
      tone=${String(props.tone ?? 'neutral')}
      ?disabled=${props.disabled === true}
      ?busy=${props.busy === true}
      type=${String(props.type ?? 'button')}
      state=${String(props.state ?? 'ready')}
      @aui-button-activated=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-button>
  `,
});

registerComponent(ButtonEntry);
