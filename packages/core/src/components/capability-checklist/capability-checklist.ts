import { css, html, nothing, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { defineComponent, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import { SurfaceElement, type SurfaceStateCopy } from '../../surface-element.js';
import { stateStyles } from '../../state-styles.js';
import type { SurfaceState } from '../../states.js';
import { formatMessage, getLocaleContext } from '../../localization.js';
import styles from './capability-checklist.css?inline';

const STATE_COPY = {
  loading: { title: 'Checking what is set up' },
  streaming: {
    title: 'Still checking some of these',
    detail: 'Items may change as each check finishes.',
  },
  empty: {
    title: 'Nothing to check',
    detail: 'No capabilities were listed for this setup.',
    action: 'Check again',
  },
  error: {
    title: 'Could not show these capabilities',
    detail: 'An item arrived without a unique id or a name.',
    action: 'Retry',
  },
  offline: {
    title: 'Showing the last check received',
    detail: 'The connection dropped, so fixes are paused until it returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Capabilities' },
} as const satisfies SurfaceStateCopy;

/**
 * Where one capability stands. `ready` is the only state that needs nothing;
 * every other state is a gap, and every gap names its fix.
 */
export const CAPABILITY_STATUSES = [
  'ready',
  'needs-your-consent',
  'needs-admin',
  'blocked',
  'checking',
  'unavailable',
] as const;

export type CapabilityStatus = (typeof CAPABILITY_STATUSES)[number];

export const CAPABILITY_CHECKLIST_TEXT_LIMITS = Object.freeze({
  id: 200,
  name: 256,
  reason: 1_024,
  group: 128,
  action: 200,
  actionLabel: 128,
});

/** Keeps one checklist from materialising an unbounded number of rows. */
export const MAX_RENDERED_CAPABILITIES = 200;

const STATUS_LABEL: Record<CapabilityStatus, string> = {
  ready: 'Ready',
  'needs-your-consent': 'Needs your permission',
  'needs-admin': 'Needs an administrator',
  blocked: 'Blocked',
  checking: 'Checking',
  unavailable: 'Unavailable',
};

/** One glyph per status so the rows are told apart with the colour removed. */
const STATUS_MARK: Record<CapabilityStatus, string> = {
  ready: '✓',
  'needs-your-consent': '?',
  'needs-admin': '!',
  blocked: '✕',
  checking: '…',
  unavailable: '–',
};

/**
 * What a person reads when the host named no remedy. Each still names who
 * acts and what they do — never a bare "not yet". `checking` resolves on its
 * own, so its copy says exactly that.
 */
const FALLBACK_REMEDY: Record<Exclude<CapabilityStatus, 'ready'>, string> = {
  'needs-your-consent': 'Give permission the next time you are asked, then check again.',
  'needs-admin': 'Ask an administrator in your organization to turn this on.',
  blocked: 'Ask an administrator what is blocking this.',
  checking: 'This updates by itself when the check finishes.',
  unavailable: 'Ask an administrator whether this can be added to your plan.',
};

const remedySchema = z.object({
  action: limitedText()
    .trim()
    .min(1)
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.action)
    .describe('Opaque host-owned action identity, handed back verbatim when the fix is chosen. Never a URL.'),
  label: limitedText()
    .trim()
    .min(1)
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.actionLabel)
    .describe('The fix in a person\'s words, e.g. "Sign in again" or "Ask your admin". It is the button text.'),
});

const capabilitySchema = z.object({
  id: limitedText()
    .trim()
    .min(1)
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.id)
    .describe('Stable opaque capability identity, unique within the checklist. Returned on a remedy request.'),
  name: limitedText()
    .trim()
    .min(1)
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.name)
    .describe('What the capability lets a person do, e.g. "Read your calendar".'),
  status: z
    .enum(CAPABILITY_STATUSES)
    .describe('Where it stands: ready, needs-your-consent, needs-admin, blocked, checking, or unavailable.'),
  reason: limitedText()
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.reason)
    .optional()
    .describe('One line saying why it is in this status, in a person\'s words.'),
  group: limitedText()
    .max(CAPABILITY_CHECKLIST_TEXT_LIMITS.group)
    .optional()
    .describe('Optional heading this item is listed under. Groups appear in first-seen order.'),
  remedy: remedySchema
    .optional()
    .describe('The fix for a non-ready item. Every status except ready and checking should carry one.'),
});

export type CapabilityRemedy = z.infer<typeof remedySchema>;
export type CapabilityItem = z.infer<typeof capabilitySchema>;

function boundedText(value: string, limit: number): string {
  if (value.length <= limit) return value;
  let end = limit - 1;
  const previous = value.charCodeAt(end - 1);
  const current = value.charCodeAt(end);
  if (previous >= 0xd800 && previous <= 0xdbff && current >= 0xdc00 && current <= 0xdfff) end -= 1;
  return `${value.slice(0, end)}…`;
}

function isNonBlank(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= limit;
}

function isCapability(item: unknown): item is CapabilityItem {
  if (item === null || typeof item !== 'object') return false;
  const candidate = item as Record<string, unknown>;
  return (
    isNonBlank(candidate.id, CAPABILITY_CHECKLIST_TEXT_LIMITS.id) &&
    isNonBlank(candidate.name, CAPABILITY_CHECKLIST_TEXT_LIMITS.name)
  );
}

function statusOf(item: CapabilityItem): CapabilityStatus {
  // An unrecognised status is a gap of unknown shape. It is never promoted to
  // ready: "blocked" asks for help, where a false "ready" hides the problem.
  return CAPABILITY_STATUSES.includes(item.status) ? item.status : 'blocked';
}

function remedyOf(item: CapabilityItem): CapabilityRemedy | undefined {
  const remedy = item.remedy;
  if (!remedy || typeof remedy !== 'object') return undefined;
  return isNonBlank(remedy.action, CAPABILITY_CHECKLIST_TEXT_LIMITS.action) &&
    isNonBlank(remedy.label, CAPABILITY_CHECKLIST_TEXT_LIMITS.actionLabel)
    ? remedy
    : undefined;
}

/**
 * What a setup can do, item by item, and the fix for every item that cannot
 * yet.
 *
 * ### Every gap names its remedy
 *
 * A checklist that says "Not available" and stops is a dead end: the person
 * learns something is wrong and nothing about who can change it. Each non-ready
 * item therefore renders either the host's remedy — a button that reports
 * `aui-remedy` with the capability id and the opaque action — or, when the
 * host supplied none, fallback copy for that status that still names who acts.
 * The missing remedy is a composition defect and is reported as a development
 * warning (`missing-remedy`).
 *
 * ### Why it is not a stepper
 *
 * `aui-stepper` is a sequence with one current step. Capabilities are
 * independent: three can need an administrator at once and none of them is
 * "current". The summary counts ready items instead of pointing at a step.
 *
 * ### It never grants anything
 *
 * A remedy button reports intent and stops. Signing in, asking for
 * permission, or opening an admin request is the host's work — the checklist
 * holds no URL, calls no service, and records no answer.
 */
@customElement('aui-capability-checklist')
export class CapabilityChecklist extends SurfaceElement {
  static override styles = [stateStyles, css`${unsafeCSS(styles)}`];
  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** What this checklist covers, in a person's words. Names the list. */
  @property({ type: String }) accessor label = '';

  /** The capabilities, in the order they should be read. */
  @property({ type: Array }) accessor items: readonly CapabilityItem[] = [];

  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied === 'error') return supplied;
    if (!Array.isArray(this.items)) return 'error';
    const ids = new Set<string>();
    for (const item of this.items) {
      if (!isCapability(item) || ids.has(item.id)) return 'error';
      ids.add(item.id);
    }
    if (supplied === 'ready' && this.items.length === 0) return 'empty';
    return supplied;
  }

  protected override reportCompositionDefects(): void {
    if (!Array.isArray(this.items)) return;
    for (const item of this.items) {
      if (!isCapability(item)) continue;
      const status = statusOf(item);
      if (status === 'ready' || status === 'checking' || remedyOf(item)) continue;
      warnDev(
        this,
        'missing-remedy',
        `item "${item.id}" is ${status} with no remedy, so generic fallback copy is shown instead ` +
          'of a fix. Pass remedy: { action, label } for every item that is not ready or checking.',
      );
      return;
    }
  }

  private requestRemedy(item: CapabilityItem, remedy: CapabilityRemedy): void {
    if (this.stateKind !== 'ready') return;
    this.dispatchEvent(
      new CustomEvent('aui-remedy', {
        detail: {
          capabilityId: boundedText(item.id, CAPABILITY_CHECKLIST_TEXT_LIMITS.id),
          action: boundedText(remedy.action, CAPABILITY_CHECKLIST_TEXT_LIMITS.action),
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** The summary line, then three rows of mark and name. */
  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-line"></span><span class="sk-row"><span class="sk-line"></span></span
      ><span class="sk-row"><span class="sk-line"></span></span><span class="sk-row"><span class="sk-line"></span></span>`;
  }

  /**
   * Checks finish one at a time; the items already resolved stay readable
   * while the rest arrive, in the checklist's own box.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /** The last known standing is still worth reading, marked stale. */
  protected override get keepsContentWhenOffline(): boolean {
    return true;
  }

  private renderItem(item: CapabilityItem, index: number, interactive: boolean): TemplateResult {
    const context = getLocaleContext(this);
    const status = statusOf(item);
    const remedy = status === 'ready' ? undefined : remedyOf(item);
    const reason = typeof item.reason === 'string' ? boundedText(item.reason, CAPABILITY_CHECKLIST_TEXT_LIMITS.reason) : '';
    const nameId = `capability-name-${index}`;
    return html`<li class="item" part="item" data-status=${status} aria-busy=${status === 'checking' ? 'true' : nothing}>
      <span class="mark" part="mark" aria-hidden="true">${STATUS_MARK[status]}</span>
      <div class="body">
        <div class="heading">
          <span class="name" part="name" id=${nameId} dir="auto">${boundedText(item.name, CAPABILITY_CHECKLIST_TEXT_LIMITS.name)}</span>
          <span class="status" part="status">${formatMessage(context, `capabilityChecklist.status.${status}`, STATUS_LABEL[status])}</span>
        </div>
        ${reason.trim() ? html`<p class="reason" part="reason" dir="auto">${reason}</p>` : nothing}
        ${status === 'ready'
          ? nothing
          : remedy
            ? html`<button
                type="button"
                class="remedy"
                part="remedy"
                aria-describedby=${nameId}
                ?disabled=${!interactive}
                @click=${() => this.requestRemedy(item, remedy)}
              >${boundedText(remedy.label, CAPABILITY_CHECKLIST_TEXT_LIMITS.actionLabel)}</button>`
            : html`<p class="fallback" part="fallback">${formatMessage(
                context,
                `capabilityChecklist.fallback.${status}`,
                FALLBACK_REMEDY[status],
              )}</p>`}
      </div>
    </li>`;
  }

  protected override renderReady(): TemplateResult {
    const context = getLocaleContext(this);
    // Read once: the getter scans every item, and each row needs its answer.
    const interactive = this.stateKind === 'ready';
    const valid = (Array.isArray(this.items) ? this.items : []).filter(isCapability);
    // The summary counts every capability; only the rows are capped.
    const total = valid.length;
    const ready = valid.filter((item) => statusOf(item) === 'ready').length;
    const items = valid.slice(0, MAX_RENDERED_CAPABILITIES);
    const omitted = total - items.length;
    const groups = new Map<string, CapabilityItem[]>();
    for (const item of items) {
      const key = typeof item.group === 'string' ? boundedText(item.group.trim(), CAPABILITY_CHECKLIST_TEXT_LIMITS.group) : '';
      const bucket = groups.get(key);
      if (bucket) bucket.push(item);
      else groups.set(key, [item]);
    }
    let index = 0;
    const percent = total === 0 ? 0 : Math.round((ready / total) * 100);

    return html`<section class="root" part="root" aria-labelledby=${this.label ? 'capability-label' : nothing}>
      <header class="header">
        ${this.label ? html`<span class="label" part="label" id="capability-label" dir="auto">${this.label}</span>` : nothing}
        <span class="summary" part="summary">${formatMessage(context, 'capabilityChecklist.summary', '{ready} of {total} ready', { ready, total })}</span>
      </header>
      <div class="meter" part="meter" aria-hidden="true"><span class="meter-fill" style="inline-size: ${percent}%"></span></div>
      ${[...groups.entries()].map(([group, members]) => html`<div class="group" part="group">
        ${group ? html`<span class="group-label" part="group-label" dir="auto">${group}</span>` : nothing}
        <ul class="items" part="items" aria-label=${group || this.label || nothing}>
          ${members.map((item) => this.renderItem(item, index++, interactive))}
        </ul>
      </div>`)}
      ${omitted > 0
        ? html`<p class="omission">${formatMessage(context, 'capabilityChecklist.omitted', '{count} more capabilities are not listed here.', { count: omitted })}</p>`
        : nothing}
    </section>`;
  }
}

export const CapabilityChecklistEntry = defineComponent({
  name: 'CapabilityChecklist',
  tagName: 'aui-capability-checklist',
  description:
    'Show what a setup can do, capability by capability, and the fix for every one that cannot. ' +
    'Give each item a unique id, a name a person understands, a status, and a one-line reason. ' +
    'Every item that is not ready or checking must carry a remedy { action, label } whose label ' +
    'names the fix ("Sign in again", "Ask your admin") — a gap without a remedy is a dead end, and ' +
    'the component shows generic fallback copy and a development warning instead. Use group to ' +
    'list items under headings. Choosing a remedy reports the capability id and action only; the ' +
    'host performs the fix.',
  props: z.object({
    label: z
      .string()
      .optional()
      .describe('What this checklist covers, e.g. "What the assistant can reach". Names the list.'),
    items: z
      .array(capabilitySchema)
      .describe('The capabilities, in reading order. ids must be unique.'),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render. Use "ready" once every check has an answer or is checking.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'items', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {
    Remedy: {
      browserName: 'aui-remedy',
      description: 'Ask the host to carry out the fix for one capability. The checklist changes nothing itself.',
      detail: z.object({
        capabilityId: z.string().describe('The id of the capability whose fix was chosen.'),
        action: z.string().describe('The opaque remedy action supplied for that capability.'),
      }),
    },
  },
  acceptsChildren: false,
  parts: [
    'root', 'label', 'summary', 'meter', 'group', 'group-label', 'items', 'item', 'mark', 'name',
    'status', 'reason', 'remedy', 'fallback', 'state', 'state-glyph', 'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      label: 'What the assistant can reach',
      state: 'ready',
      items: [
        { id: 'mail', name: 'Read your mail', status: 'ready', group: 'Your account' },
        { id: 'calendar', name: 'See your calendar', status: 'ready', group: 'Your account' },
        {
          id: 'files',
          name: 'Open your files',
          status: 'needs-your-consent',
          reason: 'You have not given permission to open files yet.',
          remedy: { action: 'request-permission', label: 'Give permission' },
          group: 'Your account',
        },
        {
          id: 'directory',
          name: 'Look up people',
          status: 'needs-admin',
          reason: 'Your organization requires an administrator to approve directory access.',
          remedy: { action: 'ask-admin', label: 'Ask your admin' },
          group: 'Your organization',
        },
        {
          id: 'sites',
          name: 'Search team sites',
          status: 'blocked',
          reason: 'A policy in your organization turns this off.',
          group: 'Your organization',
        },
        { id: 'meetings', name: 'Read meeting notes', status: 'checking', reason: 'Checking your licence.', group: 'Your organization' },
        {
          id: 'insights',
          name: 'Summarise usage',
          status: 'unavailable',
          reason: 'Not included in your current plan.',
          remedy: { action: 'view-plans', label: 'See plans' },
          group: 'Your organization',
        },
      ],
    },
  },
  render: ({ props, dispatch }) => html`
    <aui-capability-checklist
      label=${String(props.label ?? '')}
      .items=${(props.items as CapabilityItem[]) ?? []}
      state=${String(props.state ?? 'ready')}
      @aui-remedy=${(event: Event) => dispatch?.((event as CustomEvent).detail)}
    ></aui-capability-checklist>
  `,
});

registerComponent(CapabilityChecklistEntry);
