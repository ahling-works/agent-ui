import {
  importSpecifier,
  summarize,
  type CatalogComponentRecord,
  type CatalogPropertyRecord,
} from './catalog-document.js';
import { MAX_JSON_VALUES, exceedsJsonValues } from '../json-size.js';
import { findComponent } from './lookup.js';
import { componentPresentations } from './presentations.js';
import { DEFAULT_SEARCH_LIMIT, searchComponents } from './search.js';
import { htmlSnippet } from './snippets.js';
import type { CatalogSource } from './source.js';
import { readString, type JsonObject, type ToolDefinition, type ToolOutcome } from './types.js';
import { RECIPE_TOOLS, RECIPE_HANDLERS } from './recipes.js';
import { SCAFFOLDING_TOOLS, SCAFFOLDING_HANDLERS } from './scaffolding.js';
import { VALIDATION_TOOLS, VALIDATION_HANDLERS } from './validation.js';
import { THEMING_TOOLS, THEMING_HANDLERS } from './theming.js';
import { EMBED_TOOLS, EMBED_HANDLERS } from './embed.js';

/**
 * The read-only tools. Nothing here writes outside a project directory it was
 * explicitly told to write into (`add_component`, and only with `apply:
 * true`), spawns a process, or reaches the network: every answer is a
 * projection of artifacts that were already inside the installed tarball, or
 * of the consuming project's own files it was pointed at, which is what makes
 * this server safe to hand an agent with no further sandboxing.
 */

export type { JsonObject, ToolDefinition, ToolOutcome } from './types.js';
export { findComponent } from './lookup.js';
export { htmlSnippet } from './snippets.js';

const STATUS_VALUES = ['experimental', 'stable'] as const;
const MAX_SEARCH_LIMIT = 25;

const ENTRY_SELECTOR = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'The entry name, e.g. "ToolCallCard".' },
    tag: { type: 'string', description: 'The custom-element tag, e.g. "aui-tool-call-card".' },
  },
  additionalProperties: false,
} satisfies JsonObject;

const BASE_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'list_components',
    title: 'List catalog entries',
    description:
      'List every entry in the installed component catalog: tag, name, one-line summary and lifecycle status. Optionally filter by status.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: [...STATUS_VALUES],
          description: 'Return only entries at this lifecycle status.',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        catalogId: { type: 'string' },
        packageVersion: { type: 'string' },
        count: { type: 'integer' },
        components: { type: 'array', items: { type: 'object' } },
      },
      required: ['catalogId', 'count', 'components'],
    },
  },
  {
    name: 'get_component_schema',
    title: 'Get one entry contract',
    description:
      'Return one entry by name or tag: its props as a JSON-schema-like object, its events, named slots, CSS shadow parts, the copy for all six designed states, A2UI eligibility, and its import specifier.',
    inputSchema: ENTRY_SELECTOR,
    outputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        name: { type: 'string' },
        props: { type: 'object' },
        events: { type: 'array', items: { type: 'object' } },
        slots: { type: 'array', items: { type: 'object' } },
        parts: { type: 'array', items: { type: 'string' } },
        states: { type: 'object' },
      },
      required: ['tag', 'name', 'props', 'events', 'slots', 'parts', 'states'],
    },
  },
  {
    name: 'get_component_examples',
    title: 'Get worked examples for one entry',
    description:
      'Return the worked example an entry publishes — the exact props its own preview mounts, parsed through its props schema — with a ready-to-paste controlled-mode HTML snippet.',
    inputSchema: {
      ...ENTRY_SELECTOR,
      properties: {
        ...ENTRY_SELECTOR.properties,
        presentation: { type: 'string', description: 'A named preset or appearance option returned in presentation.' },
      },
    },
    outputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        import: { type: 'string' },
        examples: { type: 'array', items: { type: 'object' } },
        presentation: { type: 'array', items: { type: 'object' } },
      },
      required: ['tag', 'import', 'examples'],
    },
  },
  {
    name: 'search_components',
    title: 'Search entries by intent',
    description:
      'Rank catalog entries against a plain-language intent such as "show a tool call awaiting approval". Every hit says which fields and which words earned its rank.',
    inputSchema: {
      type: 'object',
      properties: {
        intent: {
          type: 'string',
          description: 'What the surface needs to do, in plain language.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_SEARCH_LIMIT,
          description: `How many hits to return. Defaults to ${DEFAULT_SEARCH_LIMIT}.`,
        },
      },
      required: ['intent'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string' },
        hits: { type: 'array', items: { type: 'object' } },
      },
      required: ['intent', 'hits'],
    },
  },
  {
    name: 'get_tokens',
    title: 'Get the token contract',
    description:
      'Return the --aui-* design-token contract: every custom property, its role note and its literal default. Components read only these tokens, always with a literal fallback.',
    inputSchema: {
      type: 'object',
      properties: {
        prefix: {
          type: 'string',
          description: 'Return only tokens whose name starts with this, e.g. "--aui-color".',
        },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        stylesheet: { type: 'string' },
        count: { type: 'integer' },
        tokens: { type: 'array', items: { type: 'object' } },
      },
      required: ['stylesheet', 'count', 'tokens'],
    },
  },
];

function selectEntry(source: CatalogSource, args: JsonObject): CatalogComponentRecord | ToolOutcome {
  const selector = readString(args, 'tag') ?? readString(args, 'name');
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

/** JSON Schema's spelling of one catalog prop kind. */
function schemaType(property: CatalogPropertyRecord): JsonObject {
  if (property.kind === 'string') return { type: 'string' };
  if (property.kind === 'number') return { type: 'number' };
  if (property.kind === 'boolean') return { type: 'boolean' };
  if (property.kind === 'string-or-number') return { type: ['string', 'number'] };
  // `json` covers arrays, objects and unions of them. The catalog carries the
  // exact TypeScript spelling; inventing a lossy JSON Schema for it would say
  // less than `tsType` already does, and say it wrongly.
  return {};
}

export function propsJsonSchema(component: CatalogComponentRecord): JsonObject {
  const properties: Record<string, JsonObject> = {};
  const required: string[] = [];
  for (const property of component.properties) {
    properties[property.name] = {
      ...schemaType(property),
      ...(property.description ? { description: property.description } : {}),
      tsType: property.type,
      kind: property.kind,
      source: property.source,
      ...(property.choices ? { choices: property.choices } : {}),
      ...(property.attribute ? { attribute: property.attribute } : {}),
      ...(property.reflects ? { reflects: true } : {}),
    };
    if (property.required && property.source === 'props') required.push(property.name);
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: `${component.name} props`,
    type: 'object',
    properties,
    required,
    additionalProperties: false,
  };
}


function listComponents(source: CatalogSource, args: JsonObject): ToolOutcome {
  const status = readString(args, 'status');
  if (status !== undefined && !STATUS_VALUES.includes(status as (typeof STATUS_VALUES)[number])) {
    return {
      ok: false,
      invalidParams: true,
      message: `"status" must be one of ${STATUS_VALUES.join(', ')}.`,
    };
  }
  const components = source.catalog.components
    .filter((component) => status === undefined || component.status === status)
    .map((component) => ({
      tag: component.tagName,
      name: component.name,
      summary: summarize(component.description),
      status: component.status,
      ...(component.deprecated ? { deprecated: component.deprecated } : {}),
    }));
  return {
    ok: true,
    payload: {
      catalogId: source.catalog.catalogId,
      packageVersion: source.catalog.packageVersion,
      count: components.length,
      components,
    },
  };
}

function getComponentSchema(source: CatalogSource, args: JsonObject): ToolOutcome {
  const found = selectEntry(source, args);
  if (isOutcome(found)) return found;
  return {
    ok: true,
    payload: {
      tag: found.tagName,
      name: found.name,
      status: found.status,
      ...(found.a2uiEligibility ? { a2uiEligibility: found.a2uiEligibility } : {}),
      description: found.description,
      ...(found.whenToUse ? { whenToUse: found.whenToUse } : {}),
      ...(found.doNotUse ? { doNotUse: found.doNotUse } : {}),
      ...(found.alternatives ? { alternatives: [...found.alternatives] } : {}),
      ...(found.deprecated ? { deprecated: found.deprecated } : {}),
      import: importSpecifier(found),
      acceptsChildren: found.acceptsChildren,
      props: propsJsonSchema(found),
      events: found.events.map((event) => ({
        name: event.name,
        browserName: event.browserName,
        description: event.description,
        detail: event.detail.map((field) => ({
          name: field.name,
          tsType: field.type,
          kind: field.kind,
          required: field.required,
          ...(field.description ? { description: field.description } : {}),
        })),
      })),
      slots: (found.slots ?? []).map((slot) => ({ ...slot })),
      parts: [...found.parts],
      states: found.states,
    },
  };
}

function getComponentExamples(source: CatalogSource, args: JsonObject): ToolOutcome {
  const found = selectEntry(source, args);
  if (isOutcome(found)) return found;
  const choices = componentPresentations(found);
  const requested = readString(args, 'presentation');
  const variant = choices.find((option) => option.name === requested);
  if (args['presentation'] !== undefined && !variant) {
    return { ok: false, invalidParams: true, message: 'Choose a presentation returned by get_component_examples for this entry.' };
  }
  const examples = found.preview
    ? [componentExample(found, found.preview.props, variant)]
    : [];
  return {
    ok: true,
    payload: {
      tag: found.tagName,
      name: found.name,
      import: importSpecifier(found),
      // An empty list is the honest answer for an entry that publishes no
      // worked example; inventing one from the schema would hand a caller
      // plausible props no one ever rendered.
      examples,
      presentation: choices.map(({ props, ...option }) => option),
      ...(examples.length === 0
        ? { note: `${found.name} publishes no worked example. Call get_component_schema for its contract.` }
        : {}),
    },
  };
}

function componentExample(component: CatalogComponentRecord, preview: Readonly<Record<string, unknown>>, variant?: ReturnType<typeof componentPresentations>[number]) {
  const props = variant?.props ?? preview;
  return {
    name: variant?.name ?? 'preview',
    description: variant?.description ?? `The worked example ${component.name} publishes for its own preview, parsed through its props schema.`,
    props,
    html: htmlSnippet(component, props),
  };
}

function searchTool(source: CatalogSource, args: JsonObject): ToolOutcome {
  const intent = readString(args, 'intent');
  if (!intent) {
    return { ok: false, invalidParams: true, message: '"intent" is required and must be a non-empty string.' };
  }
  const rawLimit = args['limit'];
  if (rawLimit !== undefined && (typeof rawLimit !== 'number' || !Number.isInteger(rawLimit))) {
    return { ok: false, invalidParams: true, message: '"limit" must be an integer.' };
  }
  const limit = Math.min(Math.max(typeof rawLimit === 'number' ? rawLimit : DEFAULT_SEARCH_LIMIT, 1), MAX_SEARCH_LIMIT);
  const hits = searchComponents(source.catalog.components, intent, limit, (component) =>
    summarize(component.description),
  );
  return {
    ok: true,
    payload: {
      intent,
      count: hits.length,
      hits,
      ...(hits.length === 0
        ? { note: 'Nothing matched. Try naming the surface rather than the interaction, or call list_components.' }
        : {}),
    },
  };
}

function getTokens(source: CatalogSource, args: JsonObject): ToolOutcome {
  const prefix = readString(args, 'prefix');
  const tokens = source.tokens.filter((token) => prefix === undefined || token.name.startsWith(prefix));
  return {
    ok: true,
    payload: {
      stylesheet: '@ahling_dev/agent-ui-tokens/root.css',
      usage:
        'Import the stylesheet once, before any component. Components read only --aui-* custom properties and always declare a literal fallback, so an unmapped host degrades visibly rather than silently.',
      count: tokens.length,
      tokens,
    },
  };
}

type SyncHandler = (source: CatalogSource, args: JsonObject) => ToolOutcome;
type AsyncHandler = (source: CatalogSource, args: JsonObject) => Promise<ToolOutcome>;

const BASE_HANDLERS: Readonly<Record<string, SyncHandler>> = {
  list_components: listComponents,
  get_component_schema: getComponentSchema,
  get_component_examples: getComponentExamples,
  search_components: searchTool,
  get_tokens: getTokens,
};

/**
 * Every tool this server answers, assembled from this module plus the five
 * sibling tool modules it composes. `docs/agents/README.md`'s capability
 * table and `docs/mcp-apps/catalog-server.md`'s tool table both name this
 * exact set; `server.test.ts` pins the list `tools/list` reports against it.
 */
export const CATALOG_TOOLS: readonly ToolDefinition[] = [
  ...BASE_TOOLS,
  ...RECIPE_TOOLS,
  ...SCAFFOLDING_TOOLS,
  ...VALIDATION_TOOLS,
  ...THEMING_TOOLS,
  ...EMBED_TOOLS,
];

const SYNC_HANDLERS: Readonly<Record<string, SyncHandler>> = {
  ...BASE_HANDLERS,
  ...RECIPE_HANDLERS,
  ...THEMING_HANDLERS,
  ...EMBED_HANDLERS,
};

const ASYNC_HANDLERS: Readonly<Record<string, AsyncHandler>> = {
  ...SCAFFOLDING_HANDLERS,
  ...VALIDATION_HANDLERS,
};

/** A model writes the arguments, so their size is settled before any schema reads them. */
export function oversizedArguments(args: JsonObject): ToolOutcome | undefined {
  return exceedsJsonValues(args)
    ? { ok: false, invalidParams: true, message: `Tool arguments hold at most ${MAX_JSON_VALUES} values.` }
    : undefined;
}

/**
 * Almost every tool answers synchronously — a projection of artifacts already
 * read into memory at start-up. `validate_props` and `validate_a2ui_payload`
 * are the two exceptions (a lazy built-module import, and a dynamic import of
 * a package that may not be installed), so this returns a `Promise` only for
 * those; every other call keeps returning its `ToolOutcome` directly, and
 * `server.ts`'s `tools/call` handler passes either shape straight through.
 */
export function callTool(source: CatalogSource, name: string, args: JsonObject): ToolOutcome | Promise<ToolOutcome> {
  const oversized = oversizedArguments(args);
  if (oversized) return oversized;
  const asyncHandler = ASYNC_HANDLERS[name];
  if (asyncHandler) return asyncHandler(source, args);
  const handler = SYNC_HANDLERS[name];
  if (!handler) {
    return {
      ok: false,
      invalidParams: true,
      message: `Unknown tool "${name}". Available: ${CATALOG_TOOLS.map((tool) => tool.name).join(', ')}.`,
    };
  }
  return handler(source, args);
}
