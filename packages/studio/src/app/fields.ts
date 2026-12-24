import * as z from 'zod';

/**
 * Turns a component's own prop schema into the settings a person can edit, so
 * a new catalog component needs no builder code and the panel cannot offer a
 * value the component would refuse.
 */

export type FieldControl =
  | { readonly kind: 'text'; readonly long: boolean; readonly maxLength?: number }
  | { readonly kind: 'choice'; readonly options: readonly string[] }
  | { readonly kind: 'switch' }
  | { readonly kind: 'number'; readonly integer: boolean; readonly min?: number; readonly max?: number }
  | { readonly kind: 'lines' }
  | { readonly kind: 'rows'; readonly fields: readonly Field[] }
  | { readonly kind: 'group'; readonly fields: readonly Field[] }
  | { readonly kind: 'json' };

export type Field = {
  readonly name: string;
  readonly label: string;
  readonly help: string;
  readonly required: boolean;
  readonly nullable: boolean;
  readonly control: FieldControl;
};

/** Rows inside rows inside rows stop being a form. Deeper values are edited as JSON. */
const MAX_NESTING = 2;
const LONG_TEXT = 200;
const LONG_NAMES = /(?:description|body|text|summary|content|detail|message|reason|note|rationale)$/i;

/** `effectiveDate` reads as "Effective date" and `imageUrl` as "Image URL". */
export function humanize(name: string): string {
  const words = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .map((word) => (/^(?:url|id|ai|uri|css|html|json)$/i.test(word) ? word.toUpperCase() : word.toLowerCase()));
  const sentence = words.join(' ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

type Unwrapped = { readonly schema: z.ZodType; readonly nullable: boolean; readonly help: string };

function innerOf(schema: z.ZodType): z.ZodType | undefined {
  const wraps = schema instanceof z.ZodOptional || schema instanceof z.ZodNullable || schema instanceof z.ZodDefault
    || schema instanceof z.ZodReadonly || schema instanceof z.ZodLazy;
  return wraps ? schema.unwrap() as z.ZodType : undefined;
}

function unwrap(schema: z.ZodType): Unwrapped {
  let current = schema;
  let nullable = false;
  let help = schema.description ?? '';
  for (let inner = innerOf(current); inner; inner = innerOf(current)) {
    nullable ||= current instanceof z.ZodNullable;
    current = inner;
    help ||= current.description ?? '';
  }
  return { schema: current, nullable, help };
}

/** One of several set texts. A single literal is a fixed value, not a choice. */
function choicesOf(schema: z.ZodType): readonly string[] | undefined {
  if (schema instanceof z.ZodEnum) return schema.options as readonly string[];
  return schema instanceof z.ZodLiteral && schema.def.values.length > 1 ? schema.def.values.map(String) : undefined;
}

function literalOptions(options: readonly z.ZodType[]): readonly string[] | undefined {
  const values = options.map((option) => (option instanceof z.ZodLiteral ? option.value : undefined));
  return values.every((value): value is string => typeof value === 'string') ? values : undefined;
}

function unionControl(options: readonly z.ZodType[], name: string, depth: number): FieldControl {
  const literals = literalOptions(options);
  if (literals) return { kind: 'choice', options: literals };
  // A figure that may be a number or already-formatted text is typed as text.
  const kinds = options.map((option) => controlFor(unwrap(option).schema, name, depth).kind);
  return kinds.every((kind) => kind === 'text' || kind === 'number') ? { kind: 'text', long: false } : { kind: 'json' };
}

function arrayControl(element: z.ZodType, name: string, depth: number): FieldControl {
  const item = controlFor(unwrap(element).schema, name, depth + 1);
  if (item.kind === 'text') return { kind: 'lines' };
  if (item.kind === 'group') return { kind: 'rows', fields: item.fields };
  return { kind: 'json' };
}

function textControl(schema: z.ZodString, name: string): FieldControl {
  const maxLength = schema.maxLength ?? undefined;
  const long = LONG_NAMES.test(name) && (maxLength === undefined || maxLength >= LONG_TEXT);
  return { kind: 'text', long, ...(maxLength === undefined ? {} : { maxLength }) };
}

/** Zod reports the edge of the number range, or of whole numbers, where a schema sets no limit. */
function declaredLimit(limit: number | null): number | undefined {
  return limit !== null && Math.abs(limit) < Number.MAX_SAFE_INTEGER ? limit : undefined;
}

function isInteger(schema: z.ZodNumber): boolean {
  return schema.format === 'safeint';
}

function numberControl(schema: z.ZodNumber): FieldControl {
  const min = declaredLimit(schema.minValue);
  const max = declaredLimit(schema.maxValue);
  return { kind: 'number', integer: isInteger(schema), ...(min === undefined ? {} : { min }), ...(max === undefined ? {} : { max }) };
}

function controlFor(schema: z.ZodType, name: string, depth: number): FieldControl {
  if (schema instanceof z.ZodString) return textControl(schema, name);
  if (schema instanceof z.ZodNumber) return numberControl(schema);
  if (schema instanceof z.ZodBoolean) return { kind: 'switch' };
  const choices = choicesOf(schema);
  if (choices) return { kind: 'choice', options: choices };
  if (schema instanceof z.ZodUnion) return unionControl(schema.options as readonly z.ZodType[], name, depth);
  if (depth >= MAX_NESTING) return { kind: 'json' };
  if (schema instanceof z.ZodArray) return arrayControl(schema.element as z.ZodType, name, depth);
  if (schema instanceof z.ZodObject) return { kind: 'group', fields: fieldsOf(schema, depth + 1) };
  return { kind: 'json' };
}

/** Required settings first, each group in the order the component declares them. */
export function fieldsOf(schema: z.ZodType, depth = 0): readonly Field[] {
  const target = unwrap(schema).schema;
  if (!(target instanceof z.ZodObject)) return [];
  const fields = Object.entries(target.shape as Readonly<Record<string, z.ZodType>>).map(([name, property]): Field => {
    const { schema: inner, nullable, help } = unwrap(property);
    return { name, label: humanize(name), help, required: !property.isOptional(), nullable, control: controlFor(inner, name, depth) };
  });
  return [...fields.filter((field) => field.required), ...fields.filter((field) => !field.required)];
}

/** The value a new row or a newly required setting starts with. */
export function blankValue(control: FieldControl): unknown {
  switch (control.kind) {
    case 'text': return '';
    case 'choice': return control.options[0];
    case 'switch': return false;
    case 'number': return Math.max(0, control.min ?? 0);
    case 'lines':
    case 'rows': return [];
    case 'group': return Object.fromEntries(control.fields.filter((field) => field.required).map((field) => [field.name, blankValue(field.control)]));
    case 'json': return null;
  }
}
