import { checkValue } from '../check-value.js';
import { MAX_JSON_VALUES, exceedsJsonValues } from '../json-size.js';
import type { validationMessage } from '../validation-messages.js';
import type { CatalogComponentRecord } from './catalog-document.js';
import { findComponent } from './lookup.js';
import { loadRuntimeCatalog } from './runtime-catalog.js';
import type { CatalogSource } from './source.js';
import type { JsonObject, ToolDefinition, ToolOutcome } from './types.js';

/**
 * `validate_props` (the entry's real Zod schema, loaded lazily — see
 * `runtime-catalog.ts`) and `validate_a2ui_payload` (the A2UI runtime's own
 * message schema, loaded from the CONSUMER's own `node_modules` at call time
 * so `packages/core` never gains a static dependency on `@ahling_dev/agent-ui-a2ui`
 * — that dependency runs the other way).
 */

const ENTRY_SELECTOR: JsonObject = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'The entry name, e.g. "ToolCallCard".' },
    tag: { type: 'string', description: 'The custom-element tag, e.g. "aui-tool-call-card".' },
    props: { description: 'The candidate props object to validate.' },
  },
  required: ['props'],
  additionalProperties: false,
};

const ISSUE_SCHEMA: JsonObject = {
  type: 'object',
  properties: { path: { type: 'string' }, message: { type: 'string' } },
  required: ['path', 'message'],
};

export const VALIDATION_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'validate_props',
    title: 'Validate props against an entry schema',
    description:
      'Parse a candidate props object with the real Zod schema one catalog entry publishes. Returns ok, or every issue by field path.',
    inputSchema: ENTRY_SELECTOR,
    outputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        valid: { type: 'boolean' },
        issues: { type: 'array', items: ISSUE_SCHEMA },
      },
      required: ['tag', 'valid'],
    },
  },
  {
    name: 'validate_a2ui_payload',
    title: 'Validate an A2UI agent message',
    description:
      'Parse a candidate payload against the A2UI protocol message schema (createSurface, updateComponents, updateDataModel, deleteSurface, callFunction, actionResponse), loaded from the consuming project\'s own installed @ahling_dev/agent-ui-a2ui. Answers a clear error naming that package when it is not installed.',
    inputSchema: {
      type: 'object',
      properties: { payload: { description: 'The candidate A2UI agent message.' } },
      required: ['payload'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { valid: { type: 'boolean' }, issues: { type: 'array', items: ISSUE_SCHEMA } },
      required: ['valid'],
    },
  },
];

function readEntrySelector(args: JsonObject): string | undefined {
  const raw = args['tag'] ?? args['name'];
  return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : undefined;
}

function selectComponent(source: CatalogSource, args: JsonObject): CatalogComponentRecord | ToolOutcome {
  const selector = readEntrySelector(args);
  if (!selector) {
    return {
      ok: false,
      invalidParams: true,
      message: 'Pass either "tag" (e.g. "aui-tool-call-card") or "name" (e.g. "ToolCallCard").',
    };
  }
  const component = findComponent(source.catalog.components, selector);
  if (!component) {
    return {
      ok: false,
      invalidParams: false,
      message: `No catalog entry matches "${selector}". Call list_components or search_components to find the right tag.`,
    };
  }
  return component;
}

function isOutcome(value: CatalogComponentRecord | ToolOutcome): value is ToolOutcome {
  return 'ok' in value;
}

/** A model writes the arguments, so their size is settled before any schema reads them. */
export function oversizedArguments(args: JsonObject): ToolOutcome | undefined {
  return exceedsJsonValues(args)
    ? { ok: false, invalidParams: true, message: `Tool arguments hold at most ${MAX_JSON_VALUES} values.` }
    : undefined;
}

async function validateProps(source: CatalogSource, args: JsonObject): Promise<ToolOutcome> {
  const found = selectComponent(source, args);
  if (isOutcome(found)) return found;
  if (!Object.hasOwn(args, 'props') || typeof args['props'] !== 'object' || args['props'] === null || Array.isArray(args['props'])) {
    return { ok: false, invalidParams: true, message: '"props" is required and must be an object.' };
  }
  const runtime = await loadRuntimeCatalog(source);
  const entry = runtime.get(found.name);
  if (!entry) {
    return {
      ok: false,
      invalidParams: false,
      message: `"${found.name}" is in the published catalog but its built module could not be loaded for validation.`,
    };
  }
  const result = checkValue(entry.props, args['props']);
  if (result.success) return { ok: true, payload: { tag: found.tagName, valid: true } };
  return {
    ok: true,
    payload: {
      tag: found.tagName,
      valid: false,
      issues: result.issues.map((issue) => ({
        path: issue.path.join('.') || '<root>',
        message: issue.message,
      })),
    },
  };
}

/**
 * A structural view of the ONE export `validate_a2ui_payload` reads from
 * `@ahling_dev/agent-ui-a2ui` — never the package's real type, so this file
 * carries no static (not even type-only) dependency on it. `packages/a2ui`
 * depends on `packages/core`; a static import the other way, even a type
 * import, would either fail `tsc -b` project references outright or quietly
 * reintroduce the cycle the moment someone wired the reference in to silence
 * that failure.
 */
export interface A2uiRuntimeModule {
  readonly a2uiAgentMessageSchema: {
    readonly safeParse: (value: unknown, options?: { readonly error: typeof validationMessage }) =>
      | { readonly success: true }
      | {
          readonly success: false;
          readonly error: { readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] };
        };
  };
}

export type A2uiLoader = () => Promise<A2uiRuntimeModule>;

const A2UI_PACKAGE_NAME: string = '@ahling_dev/agent-ui-a2ui';

/**
 * The default loader: a genuine dynamic `import()` of the consumer's own
 * installed package, resolved at CALL time. The specifier is read out of a
 * `string`-typed constant rather than written as a literal at the call site
 * so TypeScript cannot attempt to statically resolve the module for typing —
 * that resolution would need a project reference to `packages/a2ui` this
 * package must never declare.
 */
export const defaultA2uiLoader: A2uiLoader = () => import(A2UI_PACKAGE_NAME) as Promise<A2uiRuntimeModule>;

export async function validateA2uiPayload(
  args: JsonObject,
  loadA2ui: A2uiLoader = defaultA2uiLoader,
): Promise<ToolOutcome> {
  if (!Object.hasOwn(args, 'payload')) {
    return { ok: false, invalidParams: true, message: '"payload" is required.' };
  }
  const oversized = oversizedArguments({ payload: args['payload'] });
  if (oversized) return oversized;
  let a2ui: A2uiRuntimeModule;
  try {
    a2ui = await loadA2ui();
  } catch (error) {
    return {
      ok: false,
      invalidParams: false,
      message:
        'The A2UI runtime is not installed. Install "@ahling_dev/agent-ui-a2ui" alongside ' +
        `@ahling_dev/agent-ui-core and retry. (${error instanceof Error ? error.message : String(error)})`,
    };
  }
  const result = checkValue(a2ui.a2uiAgentMessageSchema, args['payload']);
  if (result.success) return { ok: true, payload: { valid: true } };
  return {
    ok: true,
    payload: {
      valid: false,
      issues: result.issues.map((issue) => ({
        path: issue.path.join('.') || '<root>',
        message: issue.message,
      })),
    },
  };
}

export const VALIDATION_HANDLERS: Readonly<
  Record<string, (source: CatalogSource, args: JsonObject) => Promise<ToolOutcome>>
> = {
  validate_props: validateProps,
  validate_a2ui_payload: (_source, args) => validateA2uiPayload(args),
};
