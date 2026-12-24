import type { z } from 'zod';

/**
 * The words the kit uses for a value a schema refuses.
 *
 * People and models read these through the MCP tools, the A2UI and AG-UI
 * runtimes, and recipe checks, so they belong to the kit rather than to
 * whichever Zod release is installed. A message written on a schema itself
 * always wins over these. Pass this per call, as
 * `schema.safeParse(value, { error: validationMessage })`. It is never set
 * globally, because a host may use Zod for its own forms.
 *
 * `packages/ag-ui` depends on no other package here, so it carries the same
 * file. `tools/guards/validation-messages.test.ts` keeps the two identical.
 */

type RawIssue = z.core.$ZodRawIssue;
type SizeIssue = Extract<RawIssue, { readonly code: 'too_big' | 'too_small' }>;

/** What Zod calls a type, where the kit says it another way. */
const TYPE_NAMES: Readonly<Record<string, string>> = { record: 'object', int: 'integer' };
const COUNTED: Readonly<Record<string, string>> = { string: 'character(s)', array: 'element(s)' };

function typeName(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isNaN(value)) return 'nan';
  if (value instanceof Date) return 'date';
  if (value instanceof Map) return 'map';
  if (value instanceof Set) return 'set';
  return typeof value;
}

function quoted(values: readonly unknown[], separator: string): string {
  return values.map((value) => (typeof value === 'string' ? `'${value}'` : String(value))).join(separator);
}

function wrongType(expected: string, input: unknown): string {
  if (input === undefined) return 'Required';
  if (expected === 'number' && (input === Infinity || input === -Infinity)) return 'Number must be finite';
  const received = expected === 'int' ? 'float' : typeName(input);
  return `Expected ${TYPE_NAMES[expected] ?? expected}, received ${received}`;
}

/** Zod reports a wrong literal and a wrong choice alike. Only a choice lists what it accepts. */
function wrongValue(issue: Extract<RawIssue, { readonly code: 'invalid_value' }>): string {
  const { inst, input, values } = issue;
  const def = inst?._zod.def;
  if (values.length === 1 && def && 'type' in def && def.type === 'literal') return `Invalid literal value, expected ${JSON.stringify(values[0])}`;
  const choices = quoted(values, ' | ');
  return typeof input === 'string'
    ? `Invalid enum value. Expected ${choices}, received '${input}'`
    : wrongType(choices, input);
}

function wrongSize(issue: SizeIssue): string {
  const over = issue.code === 'too_big';
  const limit = String(over ? issue.maximum : issue.minimum);
  const unit = COUNTED[issue.origin];
  if (unit) {
    const bound = over ? 'at most' : 'at least';
    return `${issue.origin === 'string' ? 'String' : 'Array'} must contain ${issue.exact ? 'exactly' : bound} ${limit} ${unit}`;
  }
  const bound = over ? 'less than' : 'greater than';
  return `Number must be ${bound} ${issue.inclusive ? 'or equal to ' : ''}${limit}`;
}

function wrongFormat(issue: Extract<RawIssue, { readonly code: 'invalid_format' }>): string {
  switch (issue.format) {
    case 'regex': return 'Invalid';
    case 'starts_with': return `Invalid input: must start with "${String(issue.prefix)}"`;
    case 'ends_with': return `Invalid input: must end with "${String(issue.suffix)}"`;
    case 'includes': return `Invalid input: must include "${String(issue.includes)}"`;
    default: return `Invalid ${issue.format}`;
  }
}

export function validationMessage(issue: RawIssue): string {
  switch (issue.code) {
    case 'invalid_type': return wrongType(issue.expected, issue.input);
    case 'invalid_value': return wrongValue(issue);
    case 'too_big':
    case 'too_small': return wrongSize(issue);
    case 'invalid_format': return wrongFormat(issue);
    case 'not_multiple_of': return `Number must be a multiple of ${String(issue.divisor)}`;
    case 'unrecognized_keys': return `Unrecognized key(s) in object: ${quoted(issue.keys, ', ')}`;
    // A record key that breaks its rule reads as that rule, at the key's own path.
    case 'invalid_key': return issue.issues[0]?.message ?? 'Invalid input';
    case 'invalid_union':
      return Array.isArray(issue.options) ? `Invalid discriminator value. Expected ${quoted(issue.options, ' | ')}` : 'Invalid input';
    default: return 'Invalid input';
  }
}
