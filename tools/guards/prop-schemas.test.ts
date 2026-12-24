import { beforeAll, describe, expect, it } from 'vitest';
import type * as z from 'zod';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { innerSchemas } from '../../scripts/props-json-schema.mts';
import { loadRealCatalog } from './load-real-components.js';

type Found = { readonly path: string; readonly schema: z.core.$ZodTypes };

function everySchema(schema: z.core.$ZodType, path: string): readonly Found[] {
  return [
    { path, schema: schema as z.core.$ZodTypes },
    ...innerSchemas(schema).flatMap(([segment, inner]) => everySchema(inner, path + segment)),
  ];
}

const rules = ({ schema }: Found) => (schema._zod.def.checks ?? []).map((check) => (check as z.core.$ZodChecks)._zod.def);
const has = (found: Found, name: string) => rules(found).some((rule) => rule.check === name);

/** "At least one" is the same however characters are counted. */
const countsText = (found: Found) => found.schema._zod.def.type === 'string'
  && rules(found).some((rule) => rule.check === 'max_length' || rule.check === 'length_equals' || (rule.check === 'min_length' && rule.minimum > 1));

/**
 * Zod 4 changed how it measures text and what it calls a whole number. A prop
 * written with Zod's own version of either would accept different values than
 * the JSON Schema, the Python SDK and an input's `maxlength` do.
 */
describe('every catalog prop', () => {
  let schemas: readonly Found[] = [];

  beforeAll(async () => {
    await loadRealCatalog();
    schemas = getCatalog().flatMap((entry) => [
      ...everySchema(entry.props, entry.name),
      ...Object.entries(entry.events).flatMap(([name, event]) => everySchema(event.detail, `${entry.name}.${name}`)),
    ]);
  });

  it('measures text with limitedText()', () => {
    const limited = schemas.filter(countsText);
    expect(limited.length).toBeGreaterThan(100);
    const zodMeasured = limited.filter(({ schema }) => !schema._zod.traits.has('AuiLimitedText'));
    expect(zodMeasured.map(({ path }) => path)).toEqual([]);
  });

  it('asks for a whole number with wholeNumber()', () => {
    const whole = schemas.filter((found) => has(found, 'number_format'));
    expect(whole.length).toBeGreaterThan(20);
    const zodWhole = whole.filter((found) => !has(found, 'less_than') && !(found.schema as unknown as z.ZodNumber).safeParse(2 ** 60).success);
    expect(zodWhole.map(({ path }) => path)).toEqual([]);
  });
});
