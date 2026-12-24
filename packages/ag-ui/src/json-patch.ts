import * as z from 'zod';
import { exceedsNodeLimit, held } from './node-limit.js';
import {
  AG_UI_LIMITS,
  cloneJsonValue,
  JsonPatchOperationSchema,
  type JsonPatchOperation,
  type JsonValue,
} from './protocol.js';
import { validationMessage } from './validation-messages.js';

export class JsonPatchError extends Error {
  readonly operationIndex: number;
  readonly path: string;

  constructor(message: string, operationIndex: number, path: string) {
    super(message);
    this.name = 'JsonPatchError';
    this.operationIndex = operationIndex;
    this.path = path;
  }
}

export type JsonPatchResult<T = unknown> =
  | { readonly success: true; readonly value: T }
  | { readonly success: false; readonly error: JsonPatchError };

function deepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((entry, index) => deepEqual(entry, right[index]));
  }
  if (
    left !== null &&
    right !== null &&
    typeof left === 'object' &&
    typeof right === 'object' &&
    !Array.isArray(left) &&
    !Array.isArray(right)
  ) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return (
      leftKeys.length === rightKeys.length &&
      leftKeys.every(
        (key) =>
          Object.hasOwn(right, key) &&
          deepEqual((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]),
      )
    );
  }
  return false;
}

function pointerSegments(pointer: string, operationIndex: number): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) {
    throw new JsonPatchError('JSON Pointer must be empty or start with "/".', operationIndex, pointer);
  }
  return pointer.slice(1).split('/').map((segment) => {
    if (/~(?:[^01]|$)/u.test(segment)) {
      throw new JsonPatchError('JSON Pointer contains an invalid escape.', operationIndex, pointer);
    }
    return segment.replaceAll('~1', '/').replaceAll('~0', '~');
  });
}

function arrayIndex(segment: string, length: number, allowAppend: boolean, operationIndex: number, path: string) {
  if (allowAppend && segment === '-') return length;
  if (!/^(?:0|[1-9]\d*)$/u.test(segment)) {
    throw new JsonPatchError(`Invalid array index "${segment}".`, operationIndex, path);
  }
  const index = Number(segment);
  const maximum = allowAppend ? length : length - 1;
  if (!Number.isSafeInteger(index) || index < 0 || index > maximum) {
    throw new JsonPatchError(`Array index ${segment} is out of bounds.`, operationIndex, path);
  }
  return index;
}

type Container = unknown[] | Record<string, unknown>;

function parentAt(document: unknown, segments: readonly string[], operationIndex: number, path: string) {
  let current = document;
  for (const segment of segments.slice(0, -1)) {
    if (Array.isArray(current)) {
      current = current[arrayIndex(segment, current.length, false, operationIndex, path)];
    } else if (current !== null && typeof current === 'object') {
      if (!Object.hasOwn(current, segment)) {
        throw new JsonPatchError(`Path segment "${segment}" does not exist.`, operationIndex, path);
      }
      current = (current as Record<string, unknown>)[segment];
    } else {
      throw new JsonPatchError(`Cannot traverse through "${segment}".`, operationIndex, path);
    }
  }
  if (!Array.isArray(current) && (current === null || typeof current !== 'object')) {
    throw new JsonPatchError('Patch target parent is not a container.', operationIndex, path);
  }
  return current as Container;
}

function valueAt(document: unknown, segments: readonly string[], operationIndex: number, path: string): unknown {
  if (segments.length === 0) return document;
  const parent = parentAt(document, segments, operationIndex, path);
  const key = segments.at(-1)!;
  if (Array.isArray(parent)) return parent[arrayIndex(key, parent.length, false, operationIndex, path)];
  if (!Object.hasOwn(parent, key)) {
    throw new JsonPatchError(`Path "${path}" does not exist.`, operationIndex, path);
  }
  return parent[key];
}

function setOwn(target: Record<string, unknown>, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

function addAt(
  document: unknown,
  segments: readonly string[],
  take: () => unknown,
  operationIndex: number,
  path: string,
): unknown {
  if (segments.length === 0) return take();
  const parent = parentAt(document, segments, operationIndex, path);
  const key = segments.at(-1)!;
  if (Array.isArray(parent)) {
    parent.splice(arrayIndex(key, parent.length, true, operationIndex, path), 0, take());
  } else {
    setOwn(parent, key, take());
  }
  return document;
}

function removeAt(document: unknown, segments: readonly string[], operationIndex: number, path: string) {
  if (segments.length === 0) return undefined;
  const parent = parentAt(document, segments, operationIndex, path);
  const key = segments.at(-1)!;
  if (Array.isArray(parent)) {
    parent.splice(arrayIndex(key, parent.length, false, operationIndex, path), 1);
  } else {
    if (!Object.hasOwn(parent, key)) {
      throw new JsonPatchError(`Path "${path}" does not exist.`, operationIndex, path);
    }
    delete parent[key];
  }
  return document;
}

function replaceAt(
  document: unknown,
  segments: readonly string[],
  take: () => unknown,
  operationIndex: number,
  path: string,
) {
  if (segments.length === 0) return take();
  const parent = parentAt(document, segments, operationIndex, path);
  const key = segments.at(-1)!;
  if (Array.isArray(parent)) {
    parent[arrayIndex(key, parent.length, false, operationIndex, path)] = take();
  } else {
    if (!Object.hasOwn(parent, key)) {
      throw new JsonPatchError(`Path "${path}" does not exist.`, operationIndex, path);
    }
    setOwn(parent, key, take());
  }
  return document;
}

const operationList = z.array(z.unknown());

/** Runs a step that reads the caller's own objects. One that throws while it is read names no operation. */
function reading<Result>(step: () => Result): Result {
  try {
    return step();
  } catch {
    throw new JsonPatchError('Invalid JSON Patch operation.', -1, '');
  }
}

/** Only the first problem is reported, so operations are read one at a time and the rest go unread. */
function checked<Schema extends z.ZodType>(schema: Schema, value: unknown, operationIndex: number): z.output<Schema> {
  const read = reading(() => schema.safeParse(value, { error: validationMessage }));
  if (read.success) return read.data;
  throw new JsonPatchError(read.error.issues[0]?.message ?? 'Invalid JSON Patch operation.', operationIndex, '');
}

/** A schema describes every bad value it finds, so what an operation holds is measured first. */
function readOperation(operation: unknown, index: number): JsonPatchOperation {
  const tooLarge = reading(() => exceedsNodeLimit(held(operation, 'value'), AG_UI_LIMITS.maxJsonNodes));
  if (tooLarge) throw new JsonPatchError('JSON payload is too large.', -1, '');
  return checked(JsonPatchOperationSchema, operation, index);
}

/** A copy the patched document may keep. Copies that share a budget are bounded together. */
function owned(value: unknown, budget?: { nodes: number }): JsonValue {
  try {
    return cloneJsonValue(value, [], undefined, budget);
  } catch (error) {
    throw new JsonPatchError(error instanceof Error ? error.message : 'Patch document is not JSON-safe.', -1, '');
  }
}

/** Applies RFC 6902 operations atomically and never mutates the input document. */
export function applyJsonPatch<T = unknown>(document: T, operations: readonly JsonPatchOperation[]): T {
  const validated = checked(operationList, operations, -1).map(readOperation);
  let next: unknown = owned(document);
  // A copy operation is a few bytes, whatever it copies, so a short patch could grow a document without end.
  const copied = { nodes: 0 };
  validated.forEach((operation, operationIndex) => {
    const segments = pointerSegments(operation.path, operationIndex);
    switch (operation.op) {
      case 'add':
        next = addAt(next, segments, () => owned(operation.value), operationIndex, operation.path);
        break;
      case 'remove':
        next = removeAt(next, segments, operationIndex, operation.path);
        break;
      case 'replace':
        next = replaceAt(next, segments, () => owned(operation.value), operationIndex, operation.path);
        break;
      case 'copy': {
        const value = valueAt(next, pointerSegments(operation.from, operationIndex), operationIndex, operation.from);
        next = addAt(next, segments, () => owned(value, copied), operationIndex, operation.path);
        break;
      }
      case 'move': {
        const from = pointerSegments(operation.from, operationIndex);
        const value = valueAt(next, from, operationIndex, operation.from);
        next = removeAt(next, from, operationIndex, operation.from);
        next = addAt(next, segments, () => value, operationIndex, operation.path);
        break;
      }
      case 'test': {
        const value = valueAt(next, segments, operationIndex, operation.path);
        if (!deepEqual(value, operation.value)) {
          throw new JsonPatchError(`Test operation failed at "${operation.path}".`, operationIndex, operation.path);
        }
        break;
      }
    }
  });
  return next as T & JsonValue;
}

export function safeApplyJsonPatch<T = unknown>(
  document: T,
  operations: readonly JsonPatchOperation[],
): JsonPatchResult<T> {
  try {
    return { success: true, value: applyJsonPatch(document, operations) };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof JsonPatchError
          ? error
          : new JsonPatchError(error instanceof Error ? error.message : 'Patch failed.', -1, ''),
    };
  }
}
