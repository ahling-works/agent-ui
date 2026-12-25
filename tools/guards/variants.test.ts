import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { enumValuesOf, propVariants, VARIANT_CAP } from './variants.js';

describe('enumValuesOf', () => {
  it('finds a plain enum', () => {
    expect(enumValuesOf(z.object({ kind: z.enum(['a', 'b']) }))).toEqual({ kind: ['a', 'b'] });
  });

  it('unwraps optional, default and nullable', () => {
    const schema = z.object({
      a: z.enum(['x', 'y']).optional(),
      b: z.enum(['p', 'q']).default('p'),
      c: z.enum(['m', 'n']).nullable(),
    });
    expect(enumValuesOf(schema)).toEqual({ a: ['x', 'y'], b: ['p', 'q'], c: ['m', 'n'] });
  });

  it('ignores non-enum props', () => {
    expect(enumValuesOf(z.object({ label: z.string(), n: z.number() }))).toEqual({});
  });

  it('unwraps an enum wrapped in .refine()', () => {
    // No current component uses .refine() on an enum prop, so nothing else in
    // this suite covers one. Zod 4 returns the refined enum itself; without
    // this test, a zod version bump that wrapped it again could silently break
    // enum detection for that shape with no test failing to say so.
    const schema = z.object({
      kind: z.enum(['a', 'b', 'c']).refine((value) => value.length > 0),
    });
    expect(enumValuesOf(schema)).toEqual({ kind: ['a', 'b', 'c'] });
  });

  it('unwraps a combination of .optional() and .refine()', () => {
    const schema = z.object({
      kind: z.enum(['a', 'b']).optional().refine((value) => value !== undefined),
    });
    expect(enumValuesOf(schema)).toEqual({ kind: ['a', 'b'] });
  });

  it('passes plain leaf types through without throwing', () => {
    // These are exactly the leaf types `unwrap` must never mistake for an
    // unhandled wrapper -- a false positive here would break enum detection
    // on every ordinary, unwrapped prop in the catalog.
    const schema = z.object({
      str: z.string(),
      num: z.number(),
      bool: z.boolean(),
      kind: z.enum(['a', 'b']),
      obj: z.object({ nested: z.string() }),
      arr: z.array(z.string()),
      rec: z.record(z.string(), z.string()),
      uni: z.union([z.string(), z.number()]),
      lit: z.literal('x'),
      unk: z.unknown(),
      any: z.any(),
    });
    expect(() => enumValuesOf(schema)).not.toThrow();
    expect(enumValuesOf(schema)).toEqual({ kind: ['a', 'b'] });
  });

  it('throws on an enum wrapped in .catch(), naming the wrapper type', () => {
    // Verified empirically: ZodCatch stores its inner schema under
    // `def.innerType`, the same key ZodOptional/ZodNullable/ZodDefault use,
    // so it trips the same "unhandled wrapper" detection.
    const schema = z.object({ kind: z.enum(['a', 'b']).catch('a') });
    expect(() => enumValuesOf(schema)).toThrow(/ZodCatch/);
  });

  it('sees an enum through .brand(), which adds no wrapper', () => {
    const schema = z.object({ kind: z.enum(['a', 'b']).brand<'Kind'>() });
    expect(enumValuesOf(schema)).toEqual({ kind: ['a', 'b'] });
  });

  it('throws on an enum wrapped in .pipe(), naming the wrapper type', () => {
    // Verified empirically: ZodPipe stores its two schemas under `def.in` and
    // `def.out`; no leaf type has both keys.
    const schema = z.object({ kind: z.enum(['a', 'b']).pipe(z.enum(['a', 'b'])) });
    expect(() => enumValuesOf(schema)).toThrow(/ZodPipe/);
  });

  it('throws on an enum wrapped in z.lazy(), naming the wrapper type', () => {
    // Verified empirically: ZodLazy stores its inner schema under
    // `def.getter`, a function rather than a schema, but the key alone is
    // enough to mark it as an unhandled wrapper.
    const schema = z.object({ kind: z.lazy(() => z.enum(['a', 'b'])) });
    expect(() => enumValuesOf(schema)).toThrow(/ZodLazy/);
  });
});

describe('propVariants', () => {
  it('produces one variant when there is no enum at all', () => {
    const { variants, dropped } = propVariants(z.object({ label: z.string() }));
    expect(variants).toHaveLength(1);
    expect(dropped).toBe(0);
    // Still a real payload, not an empty object -- otherwise a sweep over it
    // would mount nothing and pass for the wrong reason.
    expect(variants[0]!.label).toBeTypeOf('string');
  });

  it('produces one variant per enum member', () => {
    const { variants } = propVariants(z.object({ kind: z.enum(['a', 'b', 'c']) }));
    expect(variants.map((v) => v.kind).sort()).toEqual(['a', 'b', 'c']);
  });

  it('produces the cartesian product across two enums', () => {
    const { variants } = propVariants(
      z.object({ kind: z.enum(['a', 'b']), size: z.enum(['s', 'm', 'l']) }),
    );
    expect(variants).toHaveLength(6);
    expect(new Set(variants.map((v) => `${v.kind}-${v.size}`)).size).toBe(6);
  });

  it('keeps the non-enum props from the sample payload in every variant', () => {
    const { variants } = propVariants(z.object({ label: z.string(), kind: z.enum(['a', 'b']) }));
    for (const variant of variants) expect(variant.label).toBeTypeOf('string');
  });

  it('caps the product and REPORTS what it dropped', () => {
    // Five 3-member enums = 243 combinations. Silently taking the first 24
    // would read as full coverage; the dropped count is what stops that.
    const shape = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map((k) => [k, z.enum(['1', '2', '3'])]),
    );
    const { variants, dropped } = propVariants(z.object(shape));
    expect(variants).toHaveLength(VARIANT_CAP);
    expect(dropped).toBe(243 - VARIANT_CAP);
  });

  it('never returns zero variants', () => {
    // A sweep over an empty variant list passes every assertion trivially.
    expect(propVariants(z.object({})).variants.length).toBeGreaterThan(0);
  });

  it('covers every enum value at least once even when the product is capped', () => {
    // Same 243-combination / 24-cap shape as above. A slice of the raw
    // product truncates along whichever key varies slowest and loses entire
    // values -- coverage must survive the cap, not just the variant count.
    const shape = Object.fromEntries(
      ['a', 'b', 'c', 'd', 'e'].map((k) => [k, z.enum(['1', '2', '3'])]),
    );
    const { variants, uncovered } = propVariants(z.object(shape));
    for (const key of ['a', 'b', 'c', 'd', 'e']) {
      for (const value of ['1', '2', '3']) {
        expect(variants.some((v) => v[key] === value)).toBe(true);
      }
    }
    expect(uncovered).toEqual([]);
  });

  it('reports uncovered values when a single enum genuinely exceeds the cap', () => {
    // The only shape where full coverage is impossible: one enum alone has
    // more members than VARIANT_CAP. That must be visible, not hidden.
    const values = Array.from({ length: VARIANT_CAP + 6 }, (_, i) => `v${i}`) as [
      string,
      ...string[],
    ];
    const { variants, dropped, uncovered } = propVariants(z.object({ kind: z.enum(values) }));
    expect(variants).toHaveLength(VARIANT_CAP);
    expect(dropped).toBe(6);
    expect(uncovered).toHaveLength(6);
    const seen = new Set(variants.map((v) => v.kind));
    for (const pair of uncovered) {
      expect(pair.startsWith('kind=')).toBe(true);
      expect(seen.has(pair.slice('kind='.length))).toBe(false);
    }
  });

  it('can exclude an axis controlled by the outer sweep without losing the other values', () => {
    const schema = z.object({
      state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready']),
      phase: z.enum(['queued', 'running', 'awaiting-approval', 'succeeded', 'failed', 'declined']),
    });
    const result = propVariants(schema, { exclude: ['state'] });

    expect(result.variants).toHaveLength(6);
    expect(result.variants.map((variant) => variant.phase).sort()).toEqual([
      'awaiting-approval',
      'declined',
      'failed',
      'queued',
      'running',
      'succeeded',
    ]);
    expect(result.dropped).toBe(0);
    expect(result.uncovered).toEqual([]);
  });
});
