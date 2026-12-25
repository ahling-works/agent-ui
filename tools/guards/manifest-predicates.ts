import { REQUIRED_STATES, type CatalogEntry, type CatalogPropsSchema, type SurfaceState, type StateCopy } from '@ahling_dev/agent-ui-core';

/**
 * Predicates shared by every manifest-iterating guard test (catalog-conformance,
 * state-completeness, personalization) and by the discrimination cases in the same
 * files. One copy of each check, imported by both the vacuous getCatalog() assertion
 * and the in-memory discrimination case that proves the check actually rejects bad
 * input -- mirrors findCssDeclarations/stripVarExpressions in ./source-scan.ts, the
 * existing convention for guard logic that more than one call site needs.
 */

export function findMissingDescriptions(
  entries: readonly Pick<CatalogEntry, 'name' | 'description'>[],
): string[] {
  // `?.` guards a cast-bypassed entry whose `description` is missing at
  // runtime despite the (non-optional) type — see findMissingStates below
  // for why this class of entry has to be handled without throwing.
  return entries.filter((e) => !e.description?.trim()).map((e) => e.name);
}

/**
 * Checks only the immediate shape's `.describe()` — whether each top-level
 * prop key has a description directly on its own schema. It does not recurse
 * into a prop that is itself a nested `z.object({...})` (or one wrapped in
 * `.optional()`, `.nullable()`, `z.array(...)`, a union, or `.transform(...)`)
 * to check that nested object's own fields for `.describe()`. A component
 * whose `props` includes e.g. `layout: z.object({ columns: z.number() })`
 * passes this guard even though `columns` has no description and therefore
 * degrades generation quality exactly the way an undescribed top-level prop
 * does.
 *
 * Catching this correctly means unwrapping every ZodOptional / ZodNullable /
 * ZodArray / ZodUnion / ZodPipe wrapper before finding the ZodObject shape
 * underneath, recursively, at arbitrary depth — and a version that unwraps
 * only some of those wrapper types is worse than not checking at all: it
 * would report false confidence ("this passed the nested check") on exactly
 * the wrapper shapes it doesn't handle. This plan has already shipped guards
 * that over-reached in precisely this way and rejected mandated patterns
 * (findFallbackDrift and findMissingMultiplier in
 * tools/guards/adapters.test.ts both document the same trade-off). Left to
 * review rather than automated here.
 */
export function findUndescribedProps(
  entries: readonly Pick<CatalogEntry, 'name' | 'props'>[],
): string[] {
  const failures: string[] = [];
  for (const entry of entries) {
    const shape = entry.props?.shape;
    if (!shape) {
      // A cast-bypassed entry with no `props` object at all — report the
      // entry itself rather than crash on Object.entries(undefined). This is
      // exactly the malformed shape registerComponent's validate() call now
      // catches before it can reach the registry, but the guard still has to
      // survive it defensively rather than throw.
      failures.push(entry.name);
      continue;
    }
    for (const [prop, schema] of Object.entries(shape)) {
      if (!schema.description) failures.push(`${entry.name}.${prop}`);
    }
  }
  return failures;
}

export function findMissingRenderers(
  entries: readonly Pick<CatalogEntry, 'name' | 'render'>[],
): string[] {
  return entries.filter((e) => typeof e.render !== 'function').map((e) => e.name);
}

export function findDanglingReplacements(
  entries: readonly Pick<CatalogEntry, 'name' | 'deprecated'>[],
): string[] {
  const names = new Set(entries.map((e) => e.name));
  return entries
    .filter((e) => e.deprecated && !names.has(e.deprecated.replacedBy))
    .map((e) => `${e.name} -> ${e.deprecated!.replacedBy}`);
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function semverRank(value: string): readonly number[] | null {
  const match = SEMVER.exec(value.trim());
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

function isoRank(value: string): number | null {
  if (!ISO_DATE.test(value.trim())) return null;
  const time = Date.parse(`${value.trim()}T00:00:00Z`);
  return Number.isNaN(time) ? null : time;
}

/**
 * Whether `removeAfter` is strictly later than `since`.
 *
 * Semver when BOTH ends parse as semver, ISO dates when both parse as dates,
 * and `null` — "cannot be compared" — for anything else, including a mixed
 * pair. A version and a date have no common ordering, so a mixed window is
 * reported rather than silently ranked by whichever branch happened to run.
 */
export function compareDeprecationWindow(since: string, removeAfter: string): boolean | null {
  const sinceVersion = semverRank(since);
  const removeVersion = semverRank(removeAfter);
  if (sinceVersion && removeVersion) {
    for (let index = 0; index < 3; index += 1) {
      if (removeVersion[index]! !== sinceVersion[index]!) {
        return removeVersion[index]! > sinceVersion[index]!;
      }
    }
    return false;
  }
  const sinceDate = isoRank(since);
  const removeDate = isoRank(removeAfter);
  if (sinceDate !== null && removeDate !== null) return removeDate > sinceDate;
  return null;
}

/**
 * The deprecation WINDOW, not just the intent.
 *
 * `defineComponent` already refuses a deprecation missing `since` or
 * `removeAfter`; this is the catalog-wide half it cannot do — that the two
 * ends are comparable and in the right order, so the window a consumer reads
 * off an entry is one they can actually plan an upgrade against. The policy
 * the dates encode is in UPGRADING.md ("Deprecation window").
 */
export function findInvalidDeprecationWindows(
  entries: readonly Pick<CatalogEntry, 'name' | 'deprecated'>[],
): string[] {
  const failures: string[] = [];
  for (const entry of entries) {
    const deprecated = entry.deprecated;
    if (!deprecated) continue;
    const since = deprecated.since?.trim() ?? '';
    const removeAfter = deprecated.removeAfter?.trim() ?? '';
    if (!since || !removeAfter) {
      failures.push(`${entry.name} is deprecated without ${since ? 'removeAfter' : 'since'}`);
      continue;
    }
    const later = compareDeprecationWindow(since, removeAfter);
    if (later === null) {
      failures.push(
        `${entry.name} window "${since}" -> "${removeAfter}" is not two versions or two ISO dates`,
      );
    } else if (!later) {
      failures.push(`${entry.name} removeAfter "${removeAfter}" is not after since "${since}"`);
    }
  }
  return failures;
}

/**
 * Every name in `alternatives` resolves to an entry that exists.
 *
 * `alternatives` is model-facing routing: a dangling name sends a generation
 * at a component that is not in the catalog, which is worse than saying
 * nothing. Definition time cannot check this — the catalog is still
 * half-registered there — so it belongs to the guard that reads the whole
 * catalog, exactly like findDanglingReplacements.
 */
export function findUnknownAlternatives(
  entries: readonly Pick<CatalogEntry, 'name' | 'alternatives'>[],
): string[] {
  const names = new Set(entries.map((e) => e.name));
  const failures: string[] = [];
  for (const entry of entries) {
    for (const alternative of entry.alternatives ?? []) {
      if (!names.has(alternative)) failures.push(`${entry.name} -> ${alternative}`);
    }
  }
  return failures;
}

export function findMissingStates(
  entries: readonly Pick<CatalogEntry, 'name' | 'states'>[],
): string[] {
  const failures: string[] = [];
  for (const entry of entries) {
    // A cast-bypassed entry can have no `states` object at all at runtime,
    // despite the (non-optional) type — `?.` here reports every required
    // state as missing instead of throwing on `undefined[state]`.
    for (const state of REQUIRED_STATES) {
      if (!entry.states?.[state]) failures.push(`${entry.name} is missing "${state}"`);
    }
  }
  return failures;
}

// `CatalogEntry.personalization` is typed as `ZodObject | null` -- never `undefined` --
// because `defineComponent` requires an explicit choice. But `registerComponent` does
// not validate, so an entry missing the field entirely can reach the real catalog at
// runtime; that bypass is exactly what the personalization guard exists to catch.
// Widening this type to include `undefined` is what lets the discrimination case
// construct that exact runtime shape without lying to the type checker with a cast.
export type PersonalizationCheckable = {
  readonly name: string;
  readonly personalization: CatalogPropsSchema | null | undefined;
};

export function findMissingPersonalization(entries: readonly PersonalizationCheckable[]): string[] {
  return entries.filter((e) => e.personalization === undefined).map((e) => e.name);
}

export function findUndescribedPersonalizationProps(
  entries: readonly PersonalizationCheckable[],
): string[] {
  const failures: string[] = [];
  for (const entry of entries) {
    if (!entry.personalization) continue;
    const shape = entry.personalization.shape;
    if (!shape) {
      // A cast can produce a `personalization` value that is truthy but not
      // a real ZodObject (no `.shape`) — report the entry rather than crash
      // on Object.entries(undefined).
      failures.push(entry.name);
      continue;
    }
    for (const [prop, schema] of Object.entries(shape)) {
      if (!schema.description) failures.push(`${entry.name}.${prop}`);
    }
  }
  return failures;
}

// Re-exported only so callers that already import types from this module don't also
// need a separate import from '@ahling_dev/agent-ui-core' just for these two.
export type { SurfaceState, StateCopy };
