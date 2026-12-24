import { z } from 'zod';
import type { CatalogEntry } from '@ahling_dev/agent-ui-core';
import { samplePayload } from '@ahling_dev/agent-ui-a2ui';
import { previewPayload } from '../preview-payload.js';

/**
 * How many mounts one component may contribute to a sweep.
 *
 * The cartesian product grows fast — five three-member enums is 243. The cap
 * bounds COMBINATION coverage (how many of the product's cross-products get
 * mounted), never VALUE coverage: `propVariants` guarantees every individual
 * enum value appears in at least one kept variant before it spends any of
 * the cap on additional combinations. `dropped` is what keeps the
 * combination cap honest; `uncovered` is what keeps the value guarantee
 * honest on the one shape where it cannot hold -- a single enum with more
 * members than the cap itself.
 */
export const VARIANT_CAP = 24;

export type VariantSet = {
  readonly variants: readonly Record<string, unknown>[];
  readonly dropped: number;
  readonly uncovered: readonly string[];
};

export type VariantOptions = {
  /** Enum props controlled by an outer sweep and overwritten at mount time. */
  readonly exclude?: readonly string[];
  /** A validated representative payload to vary instead of the generic sample. */
  readonly base?: Readonly<Record<string, unknown>>;
};

// Zod 4's wrapper types each carry their inner schema under one of two `def`
// keys: `innerType` (ZodOptional, ZodNullable, ZodDefault, ZodCatch,
// ZodReadonly, ...) or `getter` (ZodLazy). ZodPipe, which `.transform()` also
// builds, carries two, under `in` and `out`. None of these keys appear on a
// leaf type's `def`. `.refine()` and `.brand()` add no wrapper at all: both
// return the schema they were called on, so an enum behind them is still an
// enum here.
const WRAPPER_INNER_SCHEMA_KEYS = ['innerType', 'getter'] as const;

function isUnhandledWrapper(schema: z.ZodType): boolean {
  const def: object = schema.def;
  return WRAPPER_INNER_SCHEMA_KEYS.some((key) => key in def) || ('in' in def && 'out' in def);
}

function unwrap(schema: z.ZodType): z.ZodType {
  let current = schema;
  // .optional(), .default() and .nullable() all wrap the enum we are looking
  // for. A version that unwrapped only some of them would report false
  // confidence on exactly the shapes it does not handle.
  for (;;) {
    if (current instanceof z.ZodOptional || current instanceof z.ZodNullable || current instanceof z.ZodDefault) {
      current = current.unwrap() as z.ZodType;
    } else if (isUnhandledWrapper(current)) {
      // A wrapper we don't know how to see through. Returning it as-is would
      // make an enum inside it (e.g. `.catch()`, `.pipe()`, `.lazy()`)
      // silently invisible to enumValuesOf: it would never enter the enum
      // map, never vary, and the sweep would report `dropped: 0` and
      // `uncovered: []` -- a false clean signal instead of a gap.
      throw new Error(
        `variants: unwrap() does not handle ${current.constructor.name}. An enum inside it would be silently invisible to the sweep — add a branch rather than letting it pass through.`,
      );
    } else {
      return current;
    }
  }
}

export function enumValuesOf(
  schema: z.ZodObject<z.ZodRawShape>,
): Record<string, readonly string[]> {
  const out: Record<string, readonly string[]> = {};
  for (const [key, prop] of Object.entries(schema.shape)) {
    const inner = unwrap(prop as z.ZodType);
    if (inner instanceof z.ZodEnum) out[key] = inner.options as readonly string[];
    // A choice written as `z.literal([...])` to keep its order is swept like any other.
    if (inner instanceof z.ZodLiteral && inner.def.values.length > 1) out[key] = inner.def.values.map(String);
  }
  return out;
}

/**
 * Every combination of enum-prop values, each merged over one sample payload.
 *
 * Deliberately built ON TOP of `samplePayload` rather than by changing it:
 * the satisfiability guard in `packages/a2ui` asserts each schema accepts one
 * representative instance, and one is the right number there. This is a
 * different question — what a reader can actually reach — and it needs many.
 *
 * Selection happens in two phases rather than a single `slice` of the raw
 * product, because a `slice` truncates along whichever key varies slowest —
 * on a real component that silently dropped entire enum values (not just
 * combinations) while `dropped` still read as an honest, bounded number.
 *
 *   1. Coverage: cycle every enum's values in lockstep (row i takes value
 *      `i % length` from each enum) for up to `max(enum sizes)` rows. Every
 *      value of every enum appears within that many rows, regardless of how
 *      many enums there are — cheap, because it scales with the *widest*
 *      enum, not the product.
 *   2. Fill: walk the full product in order, adding whatever the coverage
 *      phase didn't already contribute, until the cap is reached.
 *
 * `uncovered` reports any (key, value) pair that still didn't make it in —
 * only possible when a single enum alone has more members than the cap, the
 * one shape coverage can't fix without raising the cap itself.
 */
export function propVariants(
  schema: z.ZodObject<z.ZodRawShape>,
  options: VariantOptions = {},
): VariantSet {
  const base = options.base ? { ...options.base } : samplePayload(schema);
  const excluded = new Set(options.exclude ?? []);
  const enums = Object.entries(enumValuesOf(schema)).filter(([key]) => !excluded.has(key));

  if (enums.length === 0) return { variants: [base], dropped: 0, uncovered: [] };

  let combinations: Record<string, unknown>[] = [{}];
  for (const [key, values] of enums) {
    const next: Record<string, unknown>[] = [];
    for (const partial of combinations) {
      for (const value of values) next.push({ ...partial, [key]: value });
    }
    combinations = next;
  }
  const total = combinations.length;

  // Fixed key order (from `enums`) so combos built two different ways still
  // produce the same signature for dedup, whatever order Object.entries used.
  const signature = (combo: Record<string, unknown>): string =>
    enums.map(([key]) => `${key}=${String(combo[key])}`).join('|');

  const kept: Record<string, unknown>[] = [];
  const keptSignatures = new Set<string>();

  // Phase 1 -- coverage: lockstep round-robin over every enum's values.
  const maxEnumSize = Math.max(...enums.map(([, values]) => values.length));
  const coverageRows = Math.min(maxEnumSize, VARIANT_CAP);
  for (let i = 0; i < coverageRows; i++) {
    const combo: Record<string, unknown> = {};
    for (const [key, values] of enums) combo[key] = values[i % values.length];
    const sig = signature(combo);
    if (!keptSignatures.has(sig)) {
      kept.push(combo);
      keptSignatures.add(sig);
    }
  }

  // Phase 2 -- fill: walk the real product in order, skipping what coverage
  // already added, until the cap is reached.
  for (const combo of combinations) {
    if (kept.length >= VARIANT_CAP) break;
    const sig = signature(combo);
    if (!keptSignatures.has(sig)) {
      kept.push(combo);
      keptSignatures.add(sig);
    }
  }

  const coveredPairs = new Set<string>();
  for (const combo of kept) {
    for (const [key] of enums) coveredPairs.add(`${key}=${String(combo[key])}`);
  }
  const uncovered: string[] = [];
  for (const [key, values] of enums) {
    for (const value of values) {
      const pair = `${key}=${value}`;
      if (!coveredPairs.has(pair)) uncovered.push(pair);
    }
  }

  return {
    variants: kept.map((combination) => ({ ...base, ...combination })),
    dropped: total - kept.length,
    uncovered,
  };
}

/** Varies a real entry over its human-readable preview rather than generic data. */
export function entryVariants(
  entry: CatalogEntry,
  options: Omit<VariantOptions, 'base'> = {},
): VariantSet {
  return propVariants(entry.props, { ...options, base: previewPayload(entry) });
}
