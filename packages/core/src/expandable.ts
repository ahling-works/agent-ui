import { html, nothing, type TemplateResult } from 'lit';
import * as z from 'zod';
import { formatMessage, getLocaleContext } from './localization.js';

/**
 * How much room a surface has been given, and how it asks for more.
 *
 * ### The vocabulary is MCP Apps', not a second one
 *
 * The embedded-mode package already negotiates `inline`, `fullscreen` and
 * `pip` with a host, and an embedded widget asks it for more room rather than
 * taking it. A controlled component that invented
 * `expanded`/`collapsed` beside it would leave the same idea wearing two names
 * — the declarative catalog saying one thing and the embedded bridge another —
 * so the prop here is `displayMode` and its values are that enum's, narrowed
 * to the two a catalog component can actually render. `pip` is deliberately
 * absent: a picture-in-picture surface is the HOST's window management, and a
 * component cannot honour it by reflowing.
 *
 * ### It is a REQUEST, and the host owns the answer
 *
 * The same rule Drawer documents for `open`: this element never flips its own
 * `displayMode`. The expand control emits `aui-expand-requested` and stops
 * there. A host that ignores the event gets a surface that stays inline rather
 * than one that disagrees with the state its host is holding — which is what a
 * self-expanding component would produce the first time a host had a reason to
 * refuse (a narrow viewport, a print view, an embedded frame with no top
 * layer).
 *
 * The host's answer is to render the same component with
 * `display-mode="fullscreen"`, normally inside `aui-canvas`. Nothing here
 * knows the canvas exists, and no component imports it: a surface that reached
 * for the canvas itself would be a component opening a modal over its own
 * host's page.
 */
export const DISPLAY_MODES = ['inline', 'fullscreen'] as const;

export type DisplayMode = (typeof DISPLAY_MODES)[number];

/** What `aui-expand-requested` carries: the room being asked for. */
export type ExpandRequestDetail = {
  readonly mode: DisplayMode;
};

/**
 * The event name a surface reports under: `aui-<tag base>-expand-requested`.
 *
 * ### Why it is NOT one shared name across the eight surfaces
 *
 * One name reads better from a host — a single listener on a container would
 * catch every surface under it — and the generated .NET adapter cannot have
 * it. A Blazor custom event is registered GLOBALLY by browser name and bound
 * by one `[EventHandler("on...", typeof(Args))]` attribute carrying one
 * EventArgs type; eight components sharing a name emitted eight attributes for
 * the same alias, each with its own args class, which is a .NET compile error
 * rather than a style question. Making the shared name work is a generator
 * FEATURE — one shared args type, one attribute, one registration — and it is
 * logged as follow-up rather than smuggled in here as a dedup patch.
 *
 * Per-surface names are also this catalog's existing convention: every browser
 * event it ships today belongs to exactly one component.
 *
 * Components pass their tag base and never spell the name themselves, so the
 * shape stays derivable in one place if that generator feature lands.
 */
export function expandRequestedEventName(tagBase: string): string {
  return `aui-${tagBase}-expand-requested`;
}

/**
 * The `displayMode` prop, described once for every entry that carries it.
 *
 * The description is model-facing prose and is shipped, so it says the thing a
 * model gets wrong: that asking for `fullscreen` here is not what opens a
 * canvas — the host's own state is.
 */
export const displayModeProp = z
  .enum(DISPLAY_MODES)
  .optional()
  .describe(
    'How much room this surface has been given: "inline" for the normal flow, "fullscreen" ' +
      'when the host has placed it on a canvas of its own, where it renders wider and shows ' +
      'more at once. The host owns this value. Setting it does not open anything; it ' +
      'describes the room the surface is already in. Defaults to "inline".',
  );

/** The `expandable` prop, described once for every entry that carries it. */
export const expandableProp = z
  .boolean()
  .optional()
  .describe(
    'Whether this surface offers a control that asks the host for a full canvas. The control ' +
      'only reports the request — the host decides whether to honour it. Defaults to false.',
  );

/** The `Expanded` event entry every expandable component declares. */
export function expandRequestedEvent(tagBase: string) {
  return {
  browserName: expandRequestedEventName(tagBase),
  description:
    'Report that a person asked for this surface to be shown on a full canvas, or to be put ' +
    'back inline. The surface does not change size until the host sets displayMode.',
  detail: z.object({
    mode: z
      .enum(DISPLAY_MODES)
      .describe('The room being asked for: "fullscreen" to expand, "inline" to return.'),
  }),
  } as const;
}

/**
 * Emit the request. Composed, because the host listening is outside the shadow
 * root of whatever component the control lives in.
 */
export function requestDisplayMode(
  element: HTMLElement,
  tagBase: string,
  mode: DisplayMode,
): void {
  element.dispatchEvent(
    new CustomEvent<ExpandRequestDetail>(expandRequestedEventName(tagBase), {
      detail: { mode },
      bubbles: true,
      composed: true,
    }),
  );
}

/**
 * The control itself, drawn once rather than eight times.
 *
 * It is a `<button>` with a word in it, not an icon alone: the two arrows a
 * design would reach for here are the least legible glyph pair in the set, and
 * a control whose accessible name is "expand" tells a screen reader nothing
 * about WHAT expands. The caller passes the surface's own noun so the name
 * reads "Expand this chart" rather than "Expand".
 *
 * Returns `nothing` when the surface is not expandable, so a caller can put it
 * straight into a template with no conditional of its own.
 */
export function renderExpandControl(
  element: HTMLElement,
  options: {
    readonly expandable: boolean;
    readonly displayMode: DisplayMode;
    readonly surface: string;
    readonly localeKey: string;
    /** The element's tag without the `aui-` prefix, e.g. `data-grid`. */
    readonly tagBase: string;
  },
): TemplateResult | typeof nothing {
  if (!options.expandable) return nothing;
  const context = getLocaleContext(element);
  const expanded = options.displayMode === 'fullscreen';
  const next: DisplayMode = expanded ? 'inline' : 'fullscreen';
  const label = expanded
    ? formatMessage(context, `${options.localeKey}.collapse`, 'Close canvas')
    : formatMessage(context, `${options.localeKey}.expand`, 'Open canvas');
  return html`<button
    class="expand"
    part="expand"
    type="button"
    aria-label=${`${label}: ${options.surface}`}
    @click=${() => requestDisplayMode(element, options.tagBase, next)}
  >
    ${label}
  </button>`;
}
