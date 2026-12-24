import { checkValue } from '@ahling_dev/agent-ui-core';
import * as z from 'zod';
import type { A2UIComponentDefinition } from './catalog.js';

/**
 * Validates the half of the A2UI contract this library owns: the component
 * DEFINITION each catalog entry becomes.
 *
 * This remains the compatibility validator for catalog definitions. Versioned
 * lifecycle payload validation now lives at the dedicated protocol boundary,
 * while the runtime consumes only normalized, Agent UI Kit-owned operations. Keeping
 * this export focused preserves existing consumers that only need a catalog
 * conformance check.
 *
 * No SDK type crosses the public boundary: both definition and protocol shapes
 * are expressed structurally and versioned by this package.
 */
function isZodObjectSchema(value: unknown): value is z.ZodObject<z.ZodRawShape> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const candidate = value as {
    readonly _def?: { readonly type?: unknown; readonly typeName?: unknown };
    readonly safeParse?: unknown;
    readonly shape?: unknown;
  };
  return (
    (candidate._def?.type === 'object' || candidate._def?.typeName === 'ZodObject') &&
    typeof candidate.safeParse === 'function' &&
    typeof candidate.shape === 'object' &&
    candidate.shape !== null &&
    !Array.isArray(candidate.shape)
  );
}

const objectSchema = z.custom<z.ZodObject<z.ZodRawShape>>(isZodObjectSchema, {
  message: 'Input is not a Zod object schema',
});

const definitionSchema = z.object({
  // Generated browser packages can contain the trusted manifest schema and
  // this validator from distinct Zod module instances. Check the published
  // object-schema contract (`type` in Zod 4, `typeName` in a host's own Zod 3)
  // instead of package-instance identity while still requiring the operations
  // the runtime invokes.
  props: objectSchema,
  acceptsChildren: z.boolean(),
  personalization: objectSchema.nullable().optional(),
  description: z.string().trim().min(1),
  render: z.function(),
});

export const a2uiComponentDefinitionSchema =
  definitionSchema as unknown as z.ZodType<A2UIComponentDefinition>;

export const a2uiCatalogSchema = z.record(z.string(), definitionSchema) as unknown as z.ZodType<
  Record<string, A2UIComponentDefinition>
>;

export function validateA2UICatalog(catalog: unknown): string[] {
  if (typeof catalog !== 'object' || catalog === null || Array.isArray(catalog)) {
    return ['catalog is not an object of name -> definition'];
  }
  const problems: string[] = [];
  for (const [name, definition] of Object.entries(catalog)) {
    const result = checkValue(definitionSchema, definition);
    if (!result.success) {
      for (const issue of result.issues) {
        problems.push(`"${name}".${issue.path.join('.') || '<root>'}: ${issue.message}`);
      }
    }
  }
  return problems;
}
