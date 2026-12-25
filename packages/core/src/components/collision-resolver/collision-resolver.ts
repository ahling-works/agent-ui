import { html, css, unsafeCSS, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { defineComponent, registerComponent, warnDev } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import styles from './collision-resolver.css?inline';
import { SurfaceElement, type SurfaceStateCopy, renderArrivingLayout } from '../../surface-element.js';
import type { SurfaceState } from '../../states.js';
import { stateStyles } from '../../state-styles.js';
import { slottedControls } from '../../slotted-controls.js';

/**
 * The three classes this component distinguishes. Each pairs with exactly
 * one evidence kind that alone justifies rendering it, and exactly two named
 * resolution slots — nothing else this component exposes is stable API for a
 * host to project into.
 */
export const COLLISION_CLASSIFICATIONS = [
  'exact-duplicate',
  'filename-collision',
  'concurrent-edit',
] as const;

export type CollisionClassification = (typeof COLLISION_CLASSIFICATIONS)[number];

/**
 * What was actually checked. `content-verified` is a byte-for-byte re-read
 * (the only proof strong enough for `exact-duplicate`); `content-signature`
 * is a size-and-hash candidate that is NOT the same proof and can never
 * justify `exact-duplicate` on its own; `same-name` is what makes a
 * `filename-collision` a collision at all; `version-mismatch` is a stored
 * version (an ETag, a receipt) that no longer matches what was last read,
 * which is what makes an edit concurrent rather than merely late;
 * `signal-unavailable` records that a signal could not be checked at all.
 */
export const EVIDENCE_KINDS = [
  'content-verified',
  'content-signature',
  'same-name',
  'version-mismatch',
  'signal-unavailable',
] as const;

export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];

/** How strong one piece of evidence is. Only `proven` evidence of a classification's own kind unlocks it. */
export const EVIDENCE_STRENGTHS = ['proven', 'candidate', 'unavailable'] as const;

export type EvidenceStrength = (typeof EVIDENCE_STRENGTHS)[number];

/** One piece of evidence the host is presenting for its stated classification. */
export type CollisionEvidenceItem = {
  readonly kind: EvidenceKind;
  readonly strength: EvidenceStrength;
  /** A bounded, plain-language elaboration, e.g. when the check ran. */
  readonly detail?: string;
};

const CLASSIFICATION_LABEL: Record<CollisionClassification, string> = {
  'exact-duplicate': 'Exact duplicate',
  'filename-collision': 'Filename collision',
  'concurrent-edit': 'Concurrent edit',
};

const EVIDENCE_KIND_LABEL: Record<EvidenceKind, string> = {
  'content-verified': 'Contents re-read and compared byte for byte',
  'content-signature': 'Size and content signature checked',
  'same-name': 'Same name already present at the destination',
  'version-mismatch': 'Stored version no longer matches what was last read',
  'signal-unavailable': 'This signal could not be checked',
};

const EVIDENCE_STRENGTH_LABEL: Record<EvidenceStrength, string> = {
  proven: 'Proven',
  candidate: 'Candidate only',
  unavailable: 'Unavailable',
};

/**
 * The one evidence kind that, at `proven` strength, is the only thing that
 * may unlock each classification. Everything else about the evidence array
 * is display only.
 */
const CLASSIFYING_EVIDENCE_KIND: Record<CollisionClassification, EvidenceKind> = {
  'exact-duplicate': 'content-verified',
  'filename-collision': 'same-name',
  'concurrent-edit': 'version-mismatch',
};

/**
 * The exactly-two resolution slots each classification exposes. A host child
 * assigned to any other slot name has nowhere to render — not hidden, simply
 * unassigned — so a resolution the current classification does not support
 * can never appear by accident.
 */
const RESOLUTION_SLOTS: Record<CollisionClassification, readonly [string, string]> = {
  'exact-duplicate': ['resolution-skip', 'resolution-keep-both'],
  'filename-collision': ['resolution-separately-named-copy', 'resolution-replace'],
  'concurrent-edit': ['resolution-review-difference', 'resolution-overwrite'],
};

const MAX_ITEM_NAME_LENGTH = 300;
const MAX_COLLISION_KEY_LENGTH = 200;
const MAX_EVIDENCE_ITEMS = 8;
const MAX_EVIDENCE_DETAIL_LENGTH = 300;

const STATE_COPY = {
  loading: { title: 'Checking this collision' },
  streaming: {
    title: 'Evidence is still arriving',
    detail: 'The re-read has not finished. Wait for it before choosing a resolution.',
  },
  empty: {
    title: 'No evidence for this collision',
    detail: 'Nothing here supports a classification yet.',
    action: 'Check again',
  },
  error: {
    title: 'Could not classify this collision',
    detail: 'It arrived without the evidence its classification needs.',
    action: 'Retry',
  },
  offline: {
    title: 'Lost contact while checking this collision',
    detail: 'Its classification is unconfirmed until the connection returns.',
    action: 'Reconnect',
  },
  ready: { title: 'Collision' },
} as const satisfies SurfaceStateCopy;

function isBoundedNonBlank(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.length <= maxLength;
}

function isCollisionClassification(value: unknown): value is CollisionClassification {
  return (
    typeof value === 'string' &&
    (COLLISION_CLASSIFICATIONS as readonly string[]).includes(value)
  );
}

function isEvidenceItem(value: unknown): value is CollisionEvidenceItem {
  if (value === null || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.kind === 'string' &&
    (EVIDENCE_KINDS as readonly string[]).includes(record.kind) &&
    typeof record.strength === 'string' &&
    (EVIDENCE_STRENGTHS as readonly string[]).includes(record.strength) &&
    (record.detail === undefined ||
      (typeof record.detail === 'string' && record.detail.length <= MAX_EVIDENCE_DETAIL_LENGTH))
  );
}

function classificationIsEvidenced(
  evidence: readonly CollisionEvidenceItem[],
  classification: CollisionClassification,
): boolean {
  const requiredKind = CLASSIFYING_EVIDENCE_KIND[classification];
  return evidence.some((item) => item.kind === requiredKind && item.strength === 'proven');
}

/**
 * One detected collision: its classification, the evidence for that
 * classification, and a fixed pair of named slots for the host's own
 * resolution controls.
 *
 * **This component classifies nothing and resolves nothing.** The host
 * supplies `classification` and `evidence`; this element only refuses to
 * treat evidence as proof of a classification it does not actually support —
 * `exact-duplicate` renders as `error` without a `proven` `content-verified`
 * item, `filename-collision` without a `proven` `same-name` item, and
 * `concurrent-edit` without a `proven` `version-mismatch` item. A resolution
 * offered without that proof would be a guess wearing the costume of an
 * answer, so this element does not render one — `empty`, `error`, and
 * `offline` all fall through to the shared state block with no chrome at
 * all. `loading` and `streaming` reserve the ready card's own box
 * (`docs/components/states.md`, "Reserved size") but keep it inert and
 * `aria-hidden`, exactly like `loading` alone would by default: a
 * classification with its evidence still arriving is never visible, partially
 * or otherwise, alongside a resolution slot — the same "never half of itself"
 * rule `aui-approval-card` holds for a decision surface.
 *
 * Every resolution control is the HOST'S OWN light-DOM child, projected into
 * one of the exactly two slots the current classification exposes
 * (`resolution-skip` / `resolution-keep-both`,
 * `resolution-separately-named-copy` / `resolution-replace`, or
 * `resolution-review-difference` / `resolution-overwrite`). This mirrors
 * `aui-action-card`'s consent boundary rather than owning a button itself:
 * `replace` and `overwrite` are destructive, and a control that decides
 * whether a customer's file is kept or clobbered must not disappear with a
 * blocked, failed, or unregistered custom element. A `concurrent-edit`
 * collision may also project a comparison — e.g. `aui-diff-view` — into
 * the `comparison` slot once the host has one to show.
 */
@customElement('aui-collision-resolver')
export class CollisionResolver extends SurfaceElement {
  static override styles = [stateStyles, slottedControls, css`${unsafeCSS(styles)}`];

  static override stateCopy: SurfaceStateCopy = STATE_COPY;

  /** Opaque host-owned key for this collision. Never displayed. */
  @property({ type: String, attribute: 'collision-key' }) accessor collisionKey = '';

  /** The customer-visible name of the colliding file or record. */
  @property({ type: String, attribute: 'item-name' }) accessor itemName = '';

  /** Which of the three classes this collision is. Fixes which two resolution slots are exposed. */
  @property({ type: String }) accessor classification: CollisionClassification =
    'exact-duplicate';

  /** The evidence for the stated classification. */
  @property({ type: Array }) accessor evidence: readonly CollisionEvidenceItem[] = [];

  private get validatedEvidence(): readonly CollisionEvidenceItem[] | null {
    if (!Array.isArray(this.evidence) || this.evidence.length > MAX_EVIDENCE_ITEMS) return null;
    for (const item of this.evidence) {
      if (!isEvidenceItem(item)) return null;
    }
    return this.evidence;
  }

  private get resolvedClassification(): CollisionClassification {
    return isCollisionClassification(this.classification) ? this.classification : 'exact-duplicate';
  }

  /**
   * Malformed props, and evidence that does not justify the stated
   * classification, both downgrade a requested `ready`. `loading`,
   * `streaming`, `offline`, and an already-declared `error` pass straight
   * through — none of them render the chrome these props feed.
   */
  protected override get stateKind(): SurfaceState {
    const supplied = super.stateKind;
    if (supplied !== 'ready') return supplied;

    const evidence = this.validatedEvidence;
    if (
      evidence === null ||
      !isCollisionClassification(this.classification) ||
      !isBoundedNonBlank(this.itemName, MAX_ITEM_NAME_LENGTH) ||
      !isBoundedNonBlank(this.collisionKey, MAX_COLLISION_KEY_LENGTH)
    ) {
      return 'error';
    }
    if (evidence.length === 0) return 'empty';
    return classificationIsEvidenced(evidence, this.classification) ? 'ready' : 'error';
  }

  /**
   * The same failure mode `ActionCard` guards against: a classification
   * rendered ready with nothing able to act on it.
   */
  protected override reportCompositionDefects(): void {
    if (this.stateKind !== 'ready') return;
    const classification = this.resolvedClassification;
    const [firstSlot, secondSlot] = RESOLUTION_SLOTS[classification];
    const projected = Array.from(this.children).some((child) => {
      const slotName = child.getAttribute('slot');
      return slotName === firstSlot || slotName === secondSlot;
    });
    if (projected) return;
    warnDev(
      this,
      'missing-resolutions',
      `is ready with classification "${classification}" but nothing is projected into its ` +
        `"${firstSlot}" or "${secondSlot}" slot. This element never supplies its own ` +
        'resolution controls.',
    );
  }

  protected override renderLoading(): TemplateResult {
    return html`<span class="sk-row"><span class="sk-line"></span
      ><span class="sk-line"></span></span><span class="sk-block"></span><span
        class="sk-row"
      ><span class="sk-line"></span><span class="sk-line"></span></span>`;
  }

  /**
   * The card holds its own box while arriving (`docs/components/states.md`,
   * "Reserved size") — `renderReady()` becomes the in-flow spacer under both
   * `loading` and `streaming`, so the classification+evidence+resolution
   * layout never grows or shrinks the moment a decision starts arriving.
   */
  protected override get reservesReadyBox(): boolean {
    return true;
  }

  /**
   * Forces the `loading` treatment (ink hidden, inert, `aria-hidden`) for
   * `streaming` too, on top of the reserved-size spacer the getter above
   * already opts into. The base class's own default reveals `streaming`
   * content live — right for a component whose ready render is safe to see
   * half-finished, wrong here: evidence still arriving is exactly the case
   * this element refuses to pair with a resolution slot (see the class doc),
   * so the same evidence-plus-controls layout must not be partially visible
   * either. Mirrors `aui-action-card`'s identical override, translated onto
   * `SurfaceElement`'s hook instead of the free function it calls directly.
   */
  protected override renderStreaming(): TemplateResult {
    return renderArrivingLayout('loading', this.renderReady(), this.renderStateBlock('streaming'), true);
  }

  protected override renderReady(): TemplateResult {
    const classification = this.resolvedClassification;
    const evidenceItems = this.validatedEvidence ?? [];
    const [firstSlot, secondSlot] = RESOLUTION_SLOTS[classification];

    return html`
      <div class="card" part="root" data-classification=${classification}>
        <div class="summary" part="summary">
          <span class="classification" part="classification" data-classification=${classification}
            >${CLASSIFICATION_LABEL[classification]}</span
          >
          <span class="item-name" part="item-name" dir="auto">${this.itemName}</span>
        </div>

        <ul class="evidence" part="evidence">
          ${repeat(
            evidenceItems,
            (item, index) => `${item.kind}-${item.strength}-${index}`,
            (item) => html`
              <li class="evidence-item" part="evidence-item" data-strength=${item.strength}>
                <span class="evidence-kind">${EVIDENCE_KIND_LABEL[item.kind]}</span>
                <span class="evidence-strength" part="evidence-strength"
                  >${EVIDENCE_STRENGTH_LABEL[item.strength]}</span
                >
                ${item.detail ? html`<span class="evidence-detail">${item.detail}</span>` : ''}
              </li>
            `,
          )}
        </ul>

        <div class="comparison" part="comparison" ?hidden=${classification !== 'concurrent-edit'}>
          <slot name="comparison"></slot>
        </div>

        <div class="actions" part="actions">
          <slot name="${firstSlot}"></slot>
          <slot name="${secondSlot}"></slot>
        </div>
      </div>
    `;
  }
}

const evidenceItemSchema = z.object({
  kind: z
    .enum(EVIDENCE_KINDS)
    .describe(
      'What was checked: content-verified (byte-for-byte re-read), content-signature ' +
        '(size and hash candidate, never proof of an exact duplicate on its own), same-name, ' +
        'version-mismatch (the stored version no longer matches what was last read), or ' +
        'signal-unavailable.',
    ),
  strength: z
    .enum(EVIDENCE_STRENGTHS)
    .describe(
      'How strong this evidence is: proven, candidate, or unavailable. Only proven evidence ' +
        "of a classification's own kind lets it render ready.",
    ),
  detail: limitedText()
    .max(MAX_EVIDENCE_DETAIL_LENGTH)
    .optional()
    .describe('A bounded, plain-language elaboration of this evidence, e.g. when it was checked.'),
});

export const CollisionResolverEntry = defineComponent({
  name: 'CollisionResolver',
  tagName: 'aui-collision-resolver',
  description:
    'Presents one detected collision: its classification (exact-duplicate, ' +
    'filename-collision, or concurrent-edit), the evidence for that classification, and a ' +
    "fixed pair of named slots for the host's own resolution controls. Never calls Graph, " +
    'never classifies from evidence itself, and never resolves anything — classification and ' +
    'evidence come from the host, and this element falls back to an error state rather than ' +
    "rendering ready when the classification lacks proven evidence of its own kind. Every " +
    "resolution control is the host's own light-DOM child (skip/keep-both for " +
    'exact-duplicate, a separately-named-copy/replace pair for filename-collision, ' +
    'review-difference/overwrite for concurrent-edit), so a blocked or failed element can ' +
    'never remove the gate on a destructive choice.',
  whenToUse:
    'Use once a host has already detected a collision and needs to show a person the ' +
    'evidence before they choose. Project the two resolution controls the current ' +
    'classification exposes into their named slots, and for concurrent-edit optionally ' +
    'project a comparison, e.g. aui-diff-view, into the "comparison" slot.',
  doNotUse:
    'Do not use it to perform the classification from raw evidence — that judgment is the ' +
    "host's. Do not expect it to render a resolution slot the current classification does " +
    'not expose; an unmatched slot name simply has nowhere to render. Do not use it for an ' +
    'ordinary preference with no evidence behind it — that is ChoiceRow.',
  alternatives: ['ActionCard', 'ChoiceRow', 'DiffView'],
  props: z.object({
    collisionKey: limitedText()
      .trim()
      .min(1)
      .max(MAX_COLLISION_KEY_LENGTH)
      .describe(
        'Opaque host-owned key identifying this collision. Never displayed, and never itself ' +
          "the target of a resolution — the host's own projected controls already carry that " +
          'context.',
      ),
    itemName: limitedText()
      .trim()
      .min(1)
      .max(MAX_ITEM_NAME_LENGTH)
      .describe('The customer-visible name of the colliding file or record.'),
    classification: z
      .enum(COLLISION_CLASSIFICATIONS)
      .describe(
        'Which kind of collision this is. Fixes which two resolution slots this element ' +
          'exposes.',
      ),
    evidence: z
      .array(evidenceItemSchema)
      .max(MAX_EVIDENCE_ITEMS)
      .describe(
        "The evidence for this classification. A classification without proven evidence of " +
          'its own kind renders as an error instead of offering a resolution.',
      ),
    state: z
      .enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe(
        'Which designed state to render. Use "ready" once the classification and its ' +
          'evidence can be shown.',
      ),
  }),
  elementProperties: [
    { name: 'collisionKey', kind: 'string' },
    { name: 'itemName', kind: 'string' },
    { name: 'classification', kind: 'string' },
    { name: 'evidence', kind: 'json' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: true,
  parts: [
    'root',
    'summary',
    'classification',
    'item-name',
    'evidence',
    'evidence-item',
    'evidence-strength',
    'comparison',
    'actions',
    'state',
    'state-glyph',
    'state-action',
  ],
  personalization: null,
  states: STATE_COPY,
  preview: {
    props: {
      collisionKey: 'collision-482910',
      itemName: 'Q3 pricing model.xlsx',
      classification: 'filename-collision',
      evidence: [
        {
          kind: 'same-name',
          strength: 'proven',
          detail: 'A file with this exact name already exists in this folder.',
        },
        {
          kind: 'content-signature',
          strength: 'candidate',
          detail: 'Size and content signature do not match the existing file.',
        },
      ],
      state: 'ready',
    },
  },
  render: ({ props, children }) => html`
    <aui-collision-resolver
      collision-key=${String(props.collisionKey ?? '')}
      item-name=${String(props.itemName ?? '')}
      classification=${String(props.classification ?? 'exact-duplicate')}
      .evidence=${(props.evidence as CollisionEvidenceItem[]) ?? []}
      state=${String(props.state ?? 'ready')}
    >${children('children')}</aui-collision-resolver>
  `,
});

registerComponent(CollisionResolverEntry);
