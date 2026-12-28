/** One entry of a workflow component's `items`. A null entry is skipped. */
export type WorkflowItem = string | Readonly<Record<string, unknown>> | null;

/** One readable value of an item, in the order the host sent it. */
export type WorkflowField = {
  readonly key: string;
  readonly name: string;
  readonly text: string;
};

/** An item made ready to show. `source` is the host's own value, unchanged. */
export type WorkflowRow = {
  readonly source: unknown;
  readonly label: string;
  /** Every readable field but the one that names the item, and its id. */
  readonly fields: readonly WorkflowField[];
  /** The field the label was made from, when the item has no naming field. */
  readonly labelledBy?: string;
};

const LABEL_KEYS = ['label', 'title', 'name', 'description', 'id'];

/** Past this depth a value is cut, so an object that contains itself still ends. */
const MAX_DEPTH = 4;

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** `dueDate` and `due_date` both read "Due date". A word in capitals keeps them. */
export function fieldName(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[\s_-]+/).filter(Boolean);
  return capitalized(words.map((word) => (/^[A-Z0-9]{2,}$/.test(word) ? word : word.toLowerCase())).join(' '));
}

function readFields(record: Readonly<Record<string, unknown>>, depth: number): WorkflowField[] {
  return Object.entries(record)
    .map(([key, value]) => ({ key, name: fieldName(key), text: readText(value, depth) }))
    .filter(({ text }) => text !== '');
}

/**
 * A value as text a person can read, or an empty string when it holds nothing.
 *
 * Numbers and strings come back exactly as sent: no rounding, no unit, no
 * locale formatting. A nested object names its fields.
 */
export function readText(value: unknown, depth = 0): string {
  if (typeof value === 'string') return value.trim() === '' ? '' : value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
  if (typeof value !== 'object' || value === null) return '';
  if (depth === MAX_DEPTH) return '…';
  if (Array.isArray(value)) return value.map((entry) => readText(entry, depth + 1)).filter(Boolean).join(', ');
  return readFields(value as Readonly<Record<string, unknown>>, depth + 1)
    .map(({ name, text }) => `${name}: ${text}`)
    .join(', ');
}

function rowFromRecord(source: Readonly<Record<string, unknown>>): WorkflowRow | undefined {
  const fields = readFields(source, 0);
  const named = LABEL_KEYS.map((key) => fields.find((field) => field.key === key)).find(Boolean);
  if (named) return { source, label: named.text, fields: fields.filter((field) => field !== named && field.key !== 'id') };
  const [first] = fields;
  return first && { source, label: `${first.name}: ${first.text}`, fields, labelledBy: first.key };
}

function rowFrom(item: unknown): WorkflowRow | undefined {
  if (isRecord(item)) return rowFromRecord(item);
  const label = readText(item);
  return label === '' ? undefined : { source: item, label, fields: [] };
}

/**
 * The rows of an `items` value, in the host's order.
 *
 * Anything that is not an array gives no rows, and an entry with nothing
 * readable in it is skipped, so one bad entry never blanks the surface.
 */
export function workflowRows(items: unknown): readonly WorkflowRow[] {
  if (!Array.isArray(items)) return [];
  return Array.from(items, rowFrom).filter((row) => row !== undefined);
}

/** The text of one field of a row, or an empty string. */
export function fieldText(row: WorkflowRow, key: string): string {
  return row.fields.find((field) => field.key === key)?.text ?? '';
}

/** A field the host sent as a finite number. Text that looks like one is not converted. */
export function fieldNumber(row: WorkflowRow, key: string): number | undefined {
  const value = isRecord(row.source) ? row.source[key] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
