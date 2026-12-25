import * as z from 'zod';

type Check = z.core.$ZodChecks['_zod']['def'];

function checksOf(schema: z.ZodString | z.ZodNumber): readonly Check[] {
  return (schema.def.checks ?? []).map((check) => (check as z.core.$ZodChecks)._zod.def);
}

function sampleString(schema: z.ZodString, path: string): string {
  const formats = checksOf(schema).flatMap((check) => (check.check === 'string_format' ? [check] : []));
  if (formats.some(({ format }) => format === 'datetime')) {
    return path.endsWith('.end') ? '2026-01-01T01:00:00Z' : '2026-01-01T00:00:00Z';
  }
  const patterns = formats.flatMap(({ format, pattern }) => (format === 'regex' && pattern ? [pattern] : []));
  if (patterns.length > 0) {
    return ['sample', 'sample-id', '2026-01-01', '1', ''].find((candidate) =>
      patterns.every((pattern) => {
        pattern.lastIndex = 0;
        return pattern.test(candidate);
      }),
    ) ?? 'sample';
  }
  return (schema.description ?? '').includes('IANA time zone') ? 'UTC' : 'sample';
}

/** The lowest number from 1 up that the schema's limits allow. */
function sampleNumber(schema: z.ZodNumber): number {
  const checks = checksOf(schema);
  const minimum = checks.reduce((value, check) =>
    check.check === 'greater_than' ? Math.max(value, Number(check.value) + (check.inclusive ? 0 : 1)) : value, 1);
  return checks.reduce((value, check) =>
    check.check === 'less_than' ? Math.min(value, Number(check.value) - (check.inclusive ? 0 : 1)) : value, minimum);
}

function sampleScalar(schema: z.ZodType, path: string): unknown {
  if (schema instanceof z.ZodString) return sampleString(schema, path);
  if (schema instanceof z.ZodNumber) return sampleNumber(schema);
  if (schema instanceof z.ZodBoolean) return true;
  if (schema instanceof z.ZodLiteral) return schema.def.values[0];
  if (schema instanceof z.ZodEnum) return schema.options[0];
  if (schema instanceof z.ZodUnknown || schema instanceof z.ZodAny) return 'sample';
  throw new Error(
    `cannot generate a sample for "${path}" (${schema.constructor.name}). ` +
      'Add a branch to sampleValue rather than letting it emit undefined.',
  );
}

/**
 * A representative instance of a props schema — one real value per required
 * prop, so that parsing it proves the schema is satisfiable.
 *
 * Every branch returns a value the corresponding type accepts. An unsupported
 * type THROWS rather than returning undefined: a generator that quietly emits
 * undefined passes `safeParse` on any all-optional schema, and the guard built
 * on it would go green while proving nothing. Loud is the whole point.
 */
function sampleValue(schema: z.ZodType, path: string): unknown {
  if (schema instanceof z.ZodOptional || schema instanceof z.ZodNullable || schema instanceof z.ZodDefault) {
    return sampleValue(schema.unwrap() as z.ZodType, path);
  }
  if (schema instanceof z.ZodArray) {
    // One element, never zero: an empty array parses against any element type,
    // so element validation would never be exercised.
    return [sampleValue(schema.element as z.ZodType, `${path}[0]`)];
  }
  if (schema instanceof z.ZodRecord) return { key: sampleValue(schema.valueType as z.ZodType, `${path}.key`) };
  // A discriminated union is a union, so this covers both.
  if (schema instanceof z.ZodUnion) return sampleValue(schema.options[0] as z.ZodType, path);
  if (schema instanceof z.ZodObject) return samplePayload(schema, path);
  return sampleScalar(schema, path);
}

export function samplePayload(
  schema: z.ZodObject<z.ZodRawShape>,
  path = '',
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, prop] of Object.entries(schema.shape)) {
    out[key] = sampleValue(prop as z.ZodType, path ? `${path}.${key}` : key);
  }
  return out;
}
