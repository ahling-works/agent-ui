import type {
  input as ZodInput,
  output as ZodOutput,
  ZodObject,
  ZodType,
} from 'zod';
import { REQUIRED_STATES, assertStateCopy, type StateCopy, type SurfaceState } from './states.js';

/**
 * The manifest is the single source of truth. Protocol registration, embedded
 * app bundling, consumer bindings, docs, and every guard derive from it —
 * nothing is maintained per component by hand.
 *
 * Additive-only: adding a component or an optional prop is a minor bump.
 * Renaming or removing anything mints a new CATALOG_ID.
 */
export const CATALOG_ID = 'aui://agent-ui/v1';

/** One schema per field. Zod's own raw shape also admits its core-only schemas, which have no `.describe()` or `.safeParse()`. */
export type CatalogShape = Readonly<Record<string, ZodType>>;

export type CatalogPropsSchema = ZodObject<CatalogShape>;

export type CatalogPersonalizationSchema = CatalogPropsSchema | null;

export type CatalogEventDetailSchema = ZodObject<CatalogShape>;

export type CatalogEvent<
  TDetail extends CatalogEventDetailSchema = CatalogEventDetailSchema,
> = {
  readonly browserName: string;
  readonly description: string;
  readonly detail: TDetail;
};

export type CatalogEvents = Readonly<Record<string, CatalogEvent>>;

export type CatalogEventDetail<TEvent extends CatalogEvent> = ZodOutput<TEvent['detail']>;

export type CatalogDispatchDetail<TEvents extends CatalogEvents> = {
  [TName in keyof TEvents]: CatalogEventDetail<TEvents[TName]>;
}[keyof TEvents];

export type RenderFn<
  TProps extends CatalogPropsSchema = CatalogPropsSchema,
  TEvents extends CatalogEvents = CatalogEvents,
  TPersonalization extends CatalogPersonalizationSchema = null,
> = (args: {
  props: ZodOutput<TProps> &
    (TPersonalization extends CatalogPropsSchema
      ? Partial<ZodOutput<TPersonalization>>
      : unknown);
  children: (id: string, basePath?: string) => unknown;
  dispatch?: (detail: CatalogDispatchDetail<TEvents>) => void;
}) => unknown;

/**
 * Data used only by internal preview, inspection, and validation tooling.
 *
 * It is deliberately not part of the renderer or protocol adapter contract:
 * consumers still send ordinary component props, and entries that omit this
 * field keep the schema-derived fallback they have always had.
 */
export type CatalogPreview<TProps extends CatalogPropsSchema = CatalogPropsSchema> = {
  readonly props: Readonly<ZodInput<TProps>>;
};

/**
 * Where an entry sits in its lifecycle. Absent means `stable` — the catalog
 * shipped for a year without the field, so silence has to keep meaning the
 * promise it already made. `experimental` is the only way to say otherwise,
 * and it is a claim about the entry's contract, not its quality: an
 * experimental entry may still change shape under the same `CATALOG_ID`.
 */
export type CatalogStatus = 'experimental' | 'stable';

export const CATALOG_STATUSES = ['experimental', 'stable'] as const;

/** The status of an entry that does not declare one. */
export const DEFAULT_CATALOG_STATUS: CatalogStatus = 'stable';

/**
 * Whether an entry may be surfaced to a model through A2UI's declarative
 * catalog, as distinct from being reachable by a controlled, host-written
 * consumer. The two are different trust boundaries: a controlled consumer
 * imports an entry by name because a developer chose to; an A2UI catalog
 * hands its entire contents to a model, which then picks by name on its own.
 * An entry with no opinion here is `controlled-only` — invisible to A2UI —
 * because the safe failure mode for a boundary nobody has classified yet is
 * "not exposed," never "exposed until someone objects." `packages/a2ui`'s
 * `toA2UICatalog()` intentionally does NOT filter on this field: it is the
 * one place several years of tests and every doc example pass `getCatalog()`
 * through wholesale, and changing that default would silently empty every
 * one of them. The field exists for a HOST that wants to build a
 * model-selectable subset deliberately, via a filter it opts into — see
 * `packages/a2ui/src/catalog.ts`'s `isA2UIEligible()`.
 *
 * `aui-app-host` is the entry this exists for: it frames a THIRD PARTY'S
 * `ui://` resource under a capability grant the *host* controls. A model that
 * could pick `AppHost` off an A2UI catalog and hand it its own arguments
 * would be choosing what runs inside its own sandbox from inside a surface
 * that is supposed to be constraining it — the privilege boundary AppHost
 * exists to enforce, reachable from the wrong side of it. `controlled-only`
 * by omission means that reaches no host by accident.
 */
export type A2UIEligibility = 'controlled-only' | 'a2ui-eligible';

export const A2UI_ELIGIBILITIES = ['controlled-only', 'a2ui-eligible'] as const;

/** The eligibility of an entry that does not declare one: invisible to A2UI. */
export const DEFAULT_A2UI_ELIGIBILITY: A2UIEligibility = 'controlled-only';

/**
 * A deprecation is a dated promise, not a label.
 *
 * `since` is the coordinated package version that deprecated the entry and
 * `removeAfter` the earliest version — or ISO date — at which removal is
 * allowed. Both are required because a deprecation with no window is one a
 * consumer cannot plan around: they can read that something is going away but
 * not when, so the only safe response is to ignore it. See
 * [`UPGRADING.md`](../../../UPGRADING.md) for the window itself.
 */
export type CatalogDeprecation = {
  /** The entry that replaces this one. Must name an entry that exists. */
  readonly replacedBy: string;
  /** The coordinated package version that deprecated this entry, e.g. "0.6.0". */
  readonly since: string;
  /** Earliest version, or ISO date, at which removal is allowed. */
  readonly removeAfter: string;
};

export type CatalogElementProperty = {
  readonly name: string;
  readonly kind: 'string' | 'number' | 'boolean' | 'string-or-number' | 'json';
  /** Required only when the property isn't already described by props/personalization. */
  readonly description?: string;
};

const LIVE_REGION_MODE_PROPERTY: CatalogElementProperty = {
  name: 'liveRegionMode',
  kind: 'string',
  description:
    'Who owns state announcements: "standalone" keeps the component channels; "delegated" suppresses them because the composing host owns an equivalent conditional announcement.',
};

type SurfaceConstructor = CustomElementConstructor & {
  readonly ownsSurfaceLiveRegions?: boolean;
};

function withInheritedSurfaceContracts<
  TProps extends CatalogPropsSchema,
  TEvents extends CatalogEvents,
  TName extends string,
  TPersonalization extends CatalogPersonalizationSchema,
>(entry: CatalogEntry<TProps, TEvents, TName, TPersonalization>): CatalogEntry<
  TProps,
  TEvents,
  TName,
  TPersonalization
> {
  const constructor = typeof customElements === 'undefined'
    ? undefined
    : customElements.get(entry.tagName) as SurfaceConstructor | undefined;
  if (
    constructor?.ownsSurfaceLiveRegions !== true ||
    entry.elementProperties.some(({ name }) => name === LIVE_REGION_MODE_PROPERTY.name)
  ) {
    return entry;
  }
  return {
    ...entry,
    elementProperties: [...entry.elementProperties, LIVE_REGION_MODE_PROPERTY],
  };
}

export type CatalogSlot = {
  /** The exact light-DOM slot name a child supplies. */
  readonly name: string;
  /** What belongs in this region, including its interaction and trust boundary. */
  readonly description: string;
};

export type CatalogEntry<
  TProps extends CatalogPropsSchema = CatalogPropsSchema,
  TEvents extends CatalogEvents = CatalogEvents,
  TName extends string = string,
  TPersonalization extends CatalogPersonalizationSchema = CatalogPersonalizationSchema,
> = {
  readonly name: TName;
  /** The registered custom-element name. Never derive this from PascalCase. */
  readonly tagName: `aui-${string}`;
  /** LLM-facing. Written imperatively: "Use inside a Row or Column." */
  readonly description: string;
  /** Lifecycle status. Absent means `stable`; see CatalogStatus. */
  readonly status?: CatalogStatus;
  /** Absent means `controlled-only` — invisible to A2UI; see A2UIEligibility. */
  readonly a2uiEligibility?: A2UIEligibility;
  /**
   * Model-facing selection metadata: the conditions under which this entry is
   * the right choice. `description` says what a component IS; these three say
   * when to reach for it, when not to, and what to reach for instead — the
   * facts a model needs to pick between two entries that both look plausible.
   * Imperative, one or two sentences.
   */
  readonly whenToUse?: string;
  /** The conditions under which this entry is the wrong choice. */
  readonly doNotUse?: string;
  /** Entries to use instead, by `name`. Every name must exist in the catalog. */
  readonly alternatives?: readonly string[];
  readonly props: TProps;
  /** Public Lit properties a controlled consumer may set through explicit JS interop. */
  readonly elementProperties: readonly CatalogElementProperty[];
  /** Custom events emitted by this element, keyed by stable semantic callback name. */
  readonly events: TEvents;
  /** Whether declarative light-DOM children may be projected into this element. */
  readonly acceptsChildren: boolean;
  /** Named light-DOM regions supported by controlled and declarative composition. */
  readonly slots?: readonly CatalogSlot[];
  /**
   * The named regions a consumer may restyle from outside, as CSS Shadow Parts:
   * `aui-toggle::part(control)`. `::part()` is the ONLY styling hook that
   * crosses a shadow boundary, so a component that declares none can be
   * consumed but never adapted -- and a consumer who cannot adapt a component
   * rebuilds it instead. Measured 2026-08-18: `toggle` had shipped since 0.2.4
   * and the installer still hand-rolled its own in ten files.
   *
   * This is a PUBLIC CONTRACT, not documentation. A part named here is one
   * consumers will write selectors against, so removing or renaming one breaks
   * them exactly as removing a prop does. Name the few regions worth adapting,
   * not every element in the tree.
   */
  readonly parts: readonly string[];
  /** null means the component explicitly opts out of personalization. */
  readonly personalization: TPersonalization;
  readonly states: Record<SurfaceState, StateCopy>;
  readonly render: RenderFn<TProps, TEvents, TPersonalization>;
  readonly preview?: CatalogPreview<TProps>;
  readonly deprecated?: CatalogDeprecation;
};

/**
 * A definition keeps its exact schema and also remains inspectable by tooling
 * that discovers prop names dynamically.
 */
export type DefinedCatalogEntry<
  TProps extends CatalogPropsSchema,
  TEvents extends CatalogEvents,
  TName extends string,
  TPersonalization extends CatalogPersonalizationSchema = CatalogPersonalizationSchema,
> = CatalogEntry<TProps, TEvents, TName, TPersonalization> & {
  readonly props: TProps & {
    readonly shape: TProps['shape'] & CatalogShape;
  };
};

function validate<
  TProps extends CatalogPropsSchema,
  TEvents extends CatalogEvents,
  TName extends string,
  TPersonalization extends CatalogPersonalizationSchema,
>(entry: CatalogEntry<TProps, TEvents, TName, TPersonalization>): void {
  if (!entry.name.trim()) {
    throw new Error('A catalog entry needs a name.');
  }
  if (!/^aui-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.tagName)) {
    throw new Error(`"${entry.name}" has an invalid custom-element tag "${entry.tagName}".`);
  }
  if (!entry.description.trim()) {
    throw new Error(
      `"${entry.name}" needs a description. It is prompt surface the model reads.`,
    );
  }
  if (typeof entry.render !== 'function') {
    throw new Error(`"${entry.name}" has no renderer.`);
  }

  if (entry.status !== undefined && !CATALOG_STATUSES.includes(entry.status)) {
    throw new Error(
      `"${entry.name}" has an invalid status "${entry.status}". ` +
        `Use one of ${CATALOG_STATUSES.join(', ')}, or omit it for "${DEFAULT_CATALOG_STATUS}".`,
    );
  }

  for (const field of ['whenToUse', 'doNotUse'] as const) {
    const value = entry[field];
    if (value !== undefined && !value.trim()) {
      throw new Error(
        `"${entry.name}" declares a blank ${field}. Say when to reach for this entry, or omit the field.`,
      );
    }
  }
  if (entry.alternatives !== undefined) {
    if (entry.alternatives.length === 0) {
      throw new Error(
        `"${entry.name}" declares an empty alternatives list. Name an entry, or omit the field.`,
      );
    }
    const seen = new Set<string>();
    for (const alternative of entry.alternatives) {
      // `Set.add` returns the set, never a boolean — the duplicate check has
      // to be a `has` before the `add`, not a truthiness test on the add.
      if (!alternative.trim() || seen.has(alternative)) {
        throw new Error(
          `"${entry.name}" has a blank or duplicate alternative "${alternative}".`,
        );
      }
      if (alternative === entry.name) {
        throw new Error(`"${entry.name}" names itself as an alternative.`);
      }
      seen.add(alternative);
    }
    // That each name resolves to a real entry is checked by the catalog
    // conformance guard, not here: at definition time the catalog is still
    // half-registered, so an entry may legitimately point at one that has not
    // been defined yet.
  }

  // `personalization` is typed as `ZodObject | null` — never `undefined` —
  // because this is the only place that enforces the explicit choice. A cast
  // that bypasses the type checker can still omit the field entirely, so the
  // check has to be a runtime presence check, not a type-level one.
  // `Object.hasOwn` (rather than the `in` operator) is what keeps this a
  // runtime-only check: `in` would let TypeScript narrow the negative branch
  // to `never` — since the type says the field always exists — and reject
  // `entry.name` below as unreachable.
  if (!Object.hasOwn(entry, 'personalization')) {
    throw new Error(
      `"${entry.name}" has no personalization decision. Declare a schema, or pass "personalization: null" to opt out explicitly.`,
    );
  }

  for (const [prop, schema] of Object.entries(entry.props.shape)) {
    if (!schema.description) {
      throw new Error(
        `"${entry.name}" prop "${prop}" has no .describe(). ` +
          'Undescribed props degrade generation quality.',
      );
    }
  }

  const elementPropertyNames = new Set<string>();
  for (const property of entry.elementProperties) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(property.name) || !elementPropertyNames.add(property.name)) {
      throw new Error(`"${entry.name}" has an invalid or duplicate element property "${property.name}".`);
    }
    const schema = entry.props.shape[property.name] ?? entry.personalization?.shape[property.name];
    if (!schema?.description && !property.description?.trim()) {
      throw new Error(
        `"${entry.name}" element property "${property.name}" needs a description.`,
      );
    }
  }
  for (const prop of Object.keys(entry.props.shape)) {
    if (!elementPropertyNames.has(prop)) {
      throw new Error(`"${entry.name}" prop "${prop}" is not forwarded to its element.`);
    }
  }

  for (const [eventName, event] of Object.entries(entry.events)) {
    if (!eventName.trim() || !event.description.trim()) {
      throw new Error(`"${entry.name}" has an undescribed event.`);
    }
    if (!/^aui-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(event.browserName)) {
      throw new Error(
        `"${entry.name}" event "${eventName}" has an invalid browser name "${event.browserName}".`,
      );
    }
    for (const [field, schema] of Object.entries(event.detail.shape)) {
      if (!schema.description) {
        throw new Error(
          `"${entry.name}" event "${eventName}" field "${field}" has no .describe().`,
        );
      }
    }
  }

  const slotNames = new Set<string>();
  for (const slot of entry.slots ?? []) {
    if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slot.name) || slotNames.has(slot.name)) {
      throw new Error(`"${entry.name}" has an invalid or duplicate slot "${slot.name}".`);
    }
    slotNames.add(slot.name);
    if (!slot.description.trim()) {
      throw new Error(`"${entry.name}" slot "${slot.name}" needs a description.`);
    }
  }

  if (entry.preview) {
    const result = entry.props.safeParse(entry.preview.props);
    if (!result.success) {
      const issues = result.error.issues
        .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
        .join('; ');
      throw new Error(`"${entry.name}" preview props do not satisfy its schema: ${issues}`);
    }
  }

  for (const state of REQUIRED_STATES) {
    if (!entry.states[state]) {
      throw new Error(`"${entry.name}" does not declare the "${state}" state.`);
    }
  }

  // Voice-rule violations fail here, at the definition site, rather than only
  // being catchable by a guard that walks the whole catalog after the fact.
  assertStateCopy(entry.states);

  if (entry.deprecated) {
    if (!entry.deprecated.replacedBy.trim()) {
      throw new Error(
        `"${entry.name}" is deprecated but has no replacedBy pointer. ` +
          'Deprecate, never delete.',
      );
    }
    // The window, not just the intent. A deprecation a consumer cannot date
    // is one they cannot plan around, so both ends are mandatory here; that
    // removeAfter is actually LATER than since is checked by the catalog
    // conformance guard, which can compare versions and dates in one place.
    for (const field of ['since', 'removeAfter'] as const) {
      if (!entry.deprecated[field]?.trim()) {
        throw new Error(
          `"${entry.name}" is deprecated but has no ${field}. ` +
            'A deprecation needs a window a consumer can plan around.',
        );
      }
    }
  }
}

export function defineComponent<
  const TProps extends CatalogPropsSchema,
  const TEvents extends CatalogEvents,
  const TName extends string,
  const TPersonalization extends CatalogPersonalizationSchema,
>(entry: CatalogEntry<TProps, TEvents, TName, TPersonalization>): DefinedCatalogEntry<
  TProps,
  TEvents,
  TName,
  TPersonalization
> {
  const defined = withInheritedSurfaceContracts(entry);
  validate(defined);
  return defined as DefinedCatalogEntry<TProps, TEvents, TName, TPersonalization>;
}

type AnyCatalogEntry = CatalogEntry<any, any, any, any>;

const registry = new Map<string, AnyCatalogEntry>();

export function registerComponent<
  TProps extends CatalogPropsSchema,
  TEvents extends CatalogEvents,
  TName extends string,
  TPersonalization extends CatalogPersonalizationSchema,
>(entry: CatalogEntry<TProps, TEvents, TName, TPersonalization>): void {
  // defineComponent is the sanctioned path, but a cast can bypass it and
  // register an entry directly. Validating here too closes that hole — the
  // registry every gate reads from never holds an entry that skipped
  // validation. Failing at defineComponent has better locality, so it stays;
  // this repeats the same (cheap) check at the registry's actual choke point.
  const registered = withInheritedSurfaceContracts(entry);
  validate(registered);
  if (registry.has(registered.name)) {
    throw new Error(`"${entry.name}" is already registered.`);
  }
  registry.set(registered.name, registered);
}

export function getCatalog(): readonly CatalogEntry[] {
  return [...registry.values()];
}

/** Test-only. Production code never clears the registry. */
export function resetCatalog(): void {
  registry.clear();
}
