/**
 * A catalog schema as draft-07 JSON Schema, and the rules JSON Schema cannot
 * carry. `sdk-contract.json` is published and SDKs in other languages generate
 * types from it, so its spelling is ours to keep: Zod's own writer spells the
 * same schemas differently and changes with Zod.
 */
import type { z } from 'zod';

type JsonSchema = Record<string, unknown>;
type SchemaDef = z.core.$ZodTypes['_zod']['def'];
type DefOf<Type extends SchemaDef['type']> = Extract<SchemaDef, { readonly type: Type }>;
/** `.refine()` and `.superRefine()` add a check Zod leaves out of its own union. */
type RuleDef = { readonly check: 'custom' };
type CheckDef = z.core.$ZodChecks['_zod']['def'] | RuleDef;
type AnySchema = z.core.$ZodType;

const PRIMITIVES: Readonly<Record<string, string>> = { string: 'string', number: 'number', boolean: 'boolean', null: 'null' };

function defOf(schema: AnySchema): SchemaDef {
  return (schema as z.core.$ZodTypes)._zod.def;
}

/** `z.int()` and `z.email()` are a type and a check at once. */
function checksOf(schema: AnySchema): readonly CheckDef[] {
  const def = defOf(schema);
  const added = (def.checks ?? []).map((check) => (check as z.core.$ZodChecks)._zod.def);
  return 'check' in def ? [def as CheckDef, ...added] : added;
}

function isTrim(check: CheckDef): boolean {
  return check.check === 'overwrite' && check.tx(' a ') === 'a';
}

/**
 * The pattern that stands in for a minimum length measured after `.trim()`.
 * JSON Schema measures the text as sent, so without it "   " passes a schema
 * that the catalog refuses.
 */
function trimmedMinimumPattern(checks: readonly CheckDef[]): string | undefined {
  const trimAt = checks.map(isTrim).lastIndexOf(true);
  if (trimAt < 0) return undefined;
  const minimum = Math.max(0, ...checks.slice(trimAt).map((check) => (check.check === 'min_length' ? check.minimum : 0)));
  if (minimum === 0) return undefined;
  return minimum === 1 ? '\\S' : `\\S[\\s\\S]{${minimum - 2},}\\S`;
}

function withTrimmedMinimum(schema: JsonSchema, checks: readonly CheckDef[]): JsonSchema {
  const pattern = trimmedMinimumPattern(checks);
  if (!pattern) return schema;
  // A string that already has a pattern keeps it, along with its type and description.
  return 'pattern' in schema ? { ...schema, allOf: [{ pattern }] } : { ...schema, pattern };
}

function formatKeyword(check: Extract<CheckDef, { readonly check: 'string_format' }>): JsonSchema {
  if (check.format === 'datetime') return { format: 'date-time' };
  if (check.format === 'regex' && check.pattern) return { pattern: check.pattern.source };
  throw new Error(`SDK contract: no JSON Schema spelling for the string format "${check.format}".`);
}

/** The keyword one check adds. A check without one is either a trim or listed in `refinedPaths`. */
function checkKeywords(check: CheckDef, unit: 'Length' | 'Items'): JsonSchema {
  switch (check.check) {
    case 'min_length': return { [`min${unit}`]: check.minimum };
    case 'max_length': return { [`max${unit}`]: check.maximum };
    case 'length_equals': return { [`min${unit}`]: check.length, [`max${unit}`]: check.length };
    case 'greater_than': return { [check.inclusive ? 'minimum' : 'exclusiveMinimum']: check.value };
    case 'less_than': return { [check.inclusive ? 'maximum' : 'exclusiveMaximum']: check.value };
    case 'number_format': return { type: 'integer' };
    case 'string_format': return formatKeyword(check);
    case 'overwrite':
    case 'custom': return {};
    default: throw new Error(`SDK contract: no JSON Schema spelling for the check "${check.check}".`);
  }
}

function keywords(schema: AnySchema, unit: 'Length' | 'Items'): JsonSchema {
  return Object.assign({}, ...checksOf(schema).map((check) => checkKeywords(check, unit))) as JsonSchema;
}

/** The JSON type of a schema that allows every value of that type. */
function plainType(schema: AnySchema): string | undefined {
  const { type, checks } = defOf(schema);
  return checks?.length ? undefined : PRIMITIVES[type];
}

function literalValue(schema: AnySchema): unknown {
  const def = defOf(schema);
  return def.type === 'literal' && def.values.length === 1 && describedAs(schema) === undefined ? def.values[0] : undefined;
}

function literalSchema(values: readonly unknown[]): JsonSchema {
  const type = typeof values[0];
  return values.length > 1 ? { type, enum: [...values] } : { type, const: values[0] };
}

function unionSchema(options: readonly AnySchema[]): JsonSchema {
  const types = options.map(plainType);
  if (types.every((type) => type !== undefined)) {
    const unique = [...new Set(types)];
    return { type: unique.length > 1 ? unique : unique[0] };
  }
  const literals = options.map(literalValue);
  if (literals.every((value) => value !== undefined)) {
    const unique = [...new Set(literals.map((value) => typeof value))];
    return { type: unique.length > 1 ? unique : unique[0], enum: [...new Set(literals)] };
  }
  return { anyOf: options.map(jsonSchema) };
}

function nullableSchema(inner: AnySchema): JsonSchema {
  const type = plainType(inner);
  return type ? { type: [type, 'null'] } : { anyOf: [jsonSchema(inner), { type: 'null' }] };
}

function objectSchema({ shape, catchall }: DefOf<'object'>): JsonSchema {
  const fields = Object.entries(shape);
  const required = fields.filter(([, field]) => field._zod.optin === undefined).map(([name]) => name);
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map(([name, field]) => [name, jsonSchema(field)])),
    ...(required.length > 0 ? { required } : {}),
    // Zod drops an undeclared key instead of rejecting the object.
    additionalProperties: catchall === undefined || defOf(catchall).type !== 'never',
  };
}

function recordSchema({ keyType, valueType }: DefOf<'record'>): JsonSchema {
  if (plainType(keyType) !== 'string') throw new Error('SDK contract: no JSON Schema spelling for a record with restricted keys.');
  return { type: 'object', additionalProperties: jsonSchema(valueType) };
}

function body(schema: AnySchema): JsonSchema {
  const def = defOf(schema);
  switch (def.type) {
    case 'string': return { type: 'string', ...keywords(schema, 'Length') };
    case 'number': return { type: 'number', ...keywords(schema, 'Length') };
    case 'boolean':
    case 'null': return { type: def.type };
    case 'any':
    case 'unknown': return {};
    case 'literal': return literalSchema(def.values);
    case 'enum': return { type: 'string', enum: Object.values(def.entries) };
    case 'array': return { type: 'array', items: jsonSchema(def.element), ...keywords(schema, 'Items') };
    case 'record': return recordSchema(def);
    case 'object': return objectSchema(def);
    case 'union': return unionSchema(def.options);
    case 'nullable': return nullableSchema(def.innerType);
    case 'optional': return jsonSchema(def.innerType);
    case 'default': return { ...jsonSchema(def.innerType), default: def.defaultValue };
    default: throw new Error(`SDK contract: no JSON Schema spelling for "${def.type}".`);
  }
}

function describedAs(schema: AnySchema): string | undefined {
  return (schema as z.ZodType).description;
}

function jsonSchema(schema: AnySchema): JsonSchema {
  const description = describedAs(schema);
  const described = { ...body(schema), ...(description === undefined ? {} : { description }) };
  return defOf(schema).type === 'string' ? withTrimmedMinimum(described, checksOf(schema)) : described;
}

export function propsJsonSchema(schema: AnySchema): JsonSchema {
  return jsonSchema(schema);
}

export function innerSchemas(schema: AnySchema): readonly (readonly [string, AnySchema])[] {
  const def = defOf(schema);
  switch (def.type) {
    case 'optional': case 'nullable': case 'default': case 'catch': case 'readonly':
      return [['', def.innerType]];
    case 'array': return [['[]', def.element]];
    case 'record': return [['{}', def.valueType]];
    case 'object': return Object.entries(def.shape).map(([key, value]) => [`.${key}`, value] as const);
    case 'union': return def.options.map((option) => ['', option] as const);
    case 'intersection': return [['', def.left], ['', def.right]];
    case 'tuple': return def.items.map((item) => ['[]', item] as const);
    default: return [];
  }
}

/**
 * The prop paths carrying a rule JSON Schema cannot express, such as "option
 * values are unique". An SDK that validates with the schema alone must say so
 * for these rather than report a clean result it did not earn.
 */
export function refinedPaths(schema: AnySchema, path = '', seen: ReadonlySet<AnySchema> = new Set()): readonly string[] {
  if (seen.has(schema)) return [];
  const next = new Set(seen).add(schema);
  const own = checksOf(schema).some((check) => check.check === 'custom') ? [path.replace(/^\./, '')] : [];
  const nested = innerSchemas(schema).flatMap(([segment, inner]) => refinedPaths(inner, path + segment, next));
  return [...new Set([...own, ...nested])].sort();
}
