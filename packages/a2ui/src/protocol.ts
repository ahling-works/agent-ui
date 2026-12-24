import { checkValue, exceedsJsonValues, MAX_JSON_VALUES, validationMessage } from '@ahling_dev/agent-ui-core';
import { limitedText } from '@ahling_dev/agent-ui-core/prop-schemas';
import * as z from 'zod';
import { $constructor, util, type ParsePayload } from 'zod/v4/core';

/** The production protocol line. The v1 candidate is opt-in until it stabilizes. */
export const DEFAULT_A2UI_PROTOCOL_VERSION = 'v0.9' as const;
export const SUPPORTED_A2UI_PROTOCOL_VERSIONS = ['v0.9', 'v0.9.1', 'v1.0', '1.0'] as const;

export type A2UIProtocolVersion = (typeof SUPPORTED_A2UI_PROTOCOL_VERSIONS)[number];

const identifier = limitedText()
  .min(1)
  .max(256)
  .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value), 'must not contain control characters');

const componentIdentifier = limitedText()
  .min(1)
  .max(128)
  .regex(/^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u, 'must be a valid component identifier');

const functionIdentifier = limitedText()
  .min(1)
  .max(128)
  .refine(
    (value) => value === '@index' || /^(?:_|\p{ID_Start})(?:_|\p{ID_Continue})*$/u.test(value),
    'must be a valid function identifier',
  );

const jsonValueSchema: z.ZodType<unknown> = z.lazy(() =>
  z.union([
    z.null(),
    z.string(),
    z.number().finite(),
    z.boolean(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ]),
);

const jsonObjectSchema = z.record(z.string(), jsonValueSchema);

const functionCallSchema = z
  .object({
    call: functionIdentifier,
    catalogId: limitedText().min(1).max(2048).optional(),
    args: jsonObjectSchema.optional(),
    returnType: z.enum(['string', 'number', 'boolean', 'array', 'object', 'any', 'void']).optional(),
  })
  .strict();

const v09VersionSchema = z.union([z.literal('v0.9'), z.literal('v0.9.1')]);

/** An undeclared key set to `undefined` says nothing, and JSON cannot carry one. */
function withoutUndefined<Value extends object>(value: Value): Value {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Value;
}

const componentSchema = z
  .object({
    id: identifier,
    component: componentIdentifier.refine((value) => value !== 'Surface', 'Surface is reserved'),
    catalogId: limitedText().min(1).max(2048).optional(),
    accessibility: jsonObjectSchema.optional(),
  })
  .passthrough()
  .superRefine((value, context) => {
    for (const [key, entry] of Object.entries(value)) {
      if (entry !== undefined && !jsonValueSchema.safeParse(entry).success) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'component values must be JSON',
        });
      }
    }
  })
  .transform(withoutUndefined);

/** Enough to fix a message by. Past this the rest of its components go unread. */
const MAX_COMPONENT_ISSUES = 256;

/**
 * `z.array()` that stops at `MAX_COMPONENT_ISSUES`. Zod reads every item, and
 * describing a bad one takes hundreds of times the room it took to send.
 */
const ComponentList = $constructor<z.ZodArray<typeof componentSchema>>('A2uiComponentList', (inst, def) => {
  z.ZodArray.init(inst, def);
  inst._zod.parse = (payload, context) => {
    const input: unknown = payload.value;
    if (!Array.isArray(input)) {
      payload.issues.push({ code: 'invalid_type', expected: 'array', input, inst });
      return payload;
    }
    const components: z.infer<typeof componentSchema>[] = [];
    for (const [index, value] of input.entries()) {
      const read = def.element._zod.run({ value, issues: [] }, context) as ParsePayload<z.infer<typeof componentSchema>>;
      payload.issues.push(...util.prefixIssues(index, read.issues));
      if (payload.issues.length >= MAX_COMPONENT_ISSUES) break;
      components.push(read.value);
    }
    payload.value = components;
    return payload;
  };
});
const componentsSchema = new ComponentList({ type: 'array', element: componentSchema }).min(1);

const createV09Schema = z
  .object({
    version: v09VersionSchema,
    createSurface: z
      .object({
        surfaceId: identifier,
        catalogId: limitedText().min(1).max(2048),
        theme: jsonValueSchema.optional(),
        sendDataModel: z.boolean().optional(),
      })
      .strict(),
  })
  .strict();

const createV10Schema = z
  .object({
    version: z.literal('v1.0'),
    createSurface: z
      .object({
        surfaceId: identifier,
        catalogId: limitedText().min(1).max(2048).optional(),
        sendDataModel: z.boolean().optional(),
        components: componentsSchema.optional(),
        dataModel: jsonObjectSchema.optional(),
      })
      .strict(),
  })
  .strict();

const updateComponentsV09Schema = z
  .object({
    version: v09VersionSchema,
    updateComponents: z.object({ surfaceId: identifier, components: componentsSchema }).strict(),
  })
  .strict();

const updateComponentsV10Schema = z
  .object({
    version: z.literal('v1.0'),
    updateComponents: z.object({ surfaceId: identifier, components: componentsSchema }).strict(),
  })
  .strict();

const updateDataModelV09Schema = z
  .object({
    version: v09VersionSchema,
    updateDataModel: z
      .object({ surfaceId: identifier, path: limitedText().max(4096).optional(), value: jsonValueSchema.optional() })
      .strict(),
  })
  .strict();

const updateDataModelV10Schema = z
  .object({
    version: z.literal('v1.0'),
    updateDataModel: z
      .object({ surfaceId: identifier, path: limitedText().max(4096).optional(), value: jsonValueSchema.optional() })
      .strict()
      .refine((value) => Object.hasOwn(value, 'value'), {
        path: ['value'],
        message: 'Required',
      }),
  })
  .strict();

const deleteV09Schema = z
  .object({
    version: v09VersionSchema,
    deleteSurface: z.object({ surfaceId: identifier }).strict(),
  })
  .strict();

const deleteV10Schema = z
  .object({
    version: z.literal('v1.0'),
    deleteSurface: z.object({ surfaceId: identifier }).strict(),
  })
  .strict();

const callFunctionV10Schema = z
  .object({
    version: z.literal('v1.0'),
    functionCallId: identifier,
    wantResponse: z.boolean().optional(),
    callFunction: functionCallSchema.omit({ returnType: true }),
  })
  .strict();

const responseErrorSchema = z.object({ code: z.string().min(1), message: z.string().min(1) }).strict();

const actionResponseV10Schema = z.union([
  z
    .object({
      version: z.literal('v1.0'),
      actionId: identifier,
      actionResponse: z.object({ value: jsonValueSchema }).strict(),
    })
    .strict(),
  z
    .object({
      version: z.literal('v1.0'),
      actionId: identifier,
      actionResponse: z.object({ error: responseErrorSchema }).strict(),
    })
    .strict(),
]);

const finalVersion = z.literal('1.0');
const finalMetadata = z.object({
  extensions: z.record(componentIdentifier, jsonValueSchema).optional(),
}).strict();
const finalCreateSchema = createV10Schema.extend({
  version: finalVersion,
  createSurface: createV10Schema.shape.createSurface.extend({ metadata: finalMetadata.optional() }),
});
const finalNodesSchema = updateComponentsV10Schema.extend({ version: finalVersion });
const finalDataSchema = updateDataModelV10Schema.extend({ version: finalVersion });
const finalDeleteSchema = deleteV10Schema.extend({ version: finalVersion });

export const a2uiAgentMessageSchema = z.union([
  createV09Schema,
  createV10Schema,
  updateComponentsV09Schema,
  updateComponentsV10Schema,
  updateDataModelV09Schema,
  updateDataModelV10Schema,
  deleteV09Schema,
  deleteV10Schema,
  finalCreateSchema,
  finalNodesSchema,
  finalDataSchema,
  finalDeleteSchema,
  callFunctionV10Schema,
  actionResponseV10Schema,
]);

export type A2UIAgentMessage = z.infer<typeof a2uiAgentMessageSchema>;

export type A2UIRuntimeNodeInput = {
  readonly id: string;
  readonly type: string;
  readonly catalog?: string;
  readonly accessibility?: Readonly<Record<string, unknown>>;
  readonly child?: unknown;
  readonly children?: unknown;
  readonly slots: Readonly<Record<string, unknown>>;
  readonly action?: unknown;
  readonly props: Readonly<Record<string, unknown>>;
};

export type A2UIRuntimeOperation =
  | {
      readonly kind: 'create';
      readonly version: A2UIProtocolVersion;
      readonly surfaceId: string;
      readonly catalog?: string;
      readonly sendData: boolean;
      readonly theme?: unknown;
      readonly nodes: readonly A2UIRuntimeNodeInput[];
      readonly data: Readonly<Record<string, unknown>>;
    }
  | {
      readonly kind: 'nodes';
      readonly version: A2UIProtocolVersion;
      readonly surfaceId: string;
      readonly nodes: readonly A2UIRuntimeNodeInput[];
    }
  | {
      readonly kind: 'data';
      readonly version: A2UIProtocolVersion;
      readonly surfaceId: string;
      readonly path: string;
      readonly delete: boolean;
      readonly value?: unknown;
    }
  | {
      readonly kind: 'delete';
      readonly version: A2UIProtocolVersion;
      readonly surfaceId: string;
    }
  | {
      readonly kind: 'call';
      readonly version: 'v1.0';
      readonly functionCallId: string;
      readonly wantResponse: boolean;
      readonly call: {
        readonly name: string;
        readonly args: Readonly<Record<string, unknown>>;
        readonly catalog?: string;
      };
    }
  | {
      readonly kind: 'action-response';
      readonly version: 'v1.0';
      readonly actionId: string;
      readonly value?: unknown;
      readonly error?: { readonly code: string; readonly message: string };
    };

export type A2UIProtocolProblem = {
  readonly path: string;
  readonly message: string;
};

export type A2UIProtocolParseResult =
  | { readonly success: true; readonly operation: A2UIRuntimeOperation }
  | { readonly success: false; readonly problems: readonly A2UIProtocolProblem[] };

const commonComponentKeys = new Set([
  'id',
  'component',
  'catalogId',
  'accessibility',
  'child',
  'children',
  'action',
]);

export const A2UI_NAMED_CHILD_SLOTS = [
  'primary',
  'secondary',
  'evidence',
  'actions',
  'free-text',
  'toolbar',
  'attachments',
  'send-glyph',
] as const;

const namedChildSlots = new Set<string>(A2UI_NAMED_CHILD_SLOTS);

function isFinalFunction(entries: readonly [string, unknown][]): boolean {
  return entries.some(([key, value]) => key === '@call' && typeof value === 'string')
    && entries.every(([key]) => ['@call', 'args', 'catalogId'].includes(key));
}

function normalizeFinalExpressions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeFinalExpressions);
  if (typeof value !== 'object' || value === null) return value;

  // Explicit, single-purpose binding descriptors. Arbitrary JSON in the
  // data model never passes through this normalization.
  const entries = Object.entries(value);
  if (entries.length === 1 && typeof entries[0]?.[1] === 'string' && entries[0][0] === '@path') {
    return { path: entries[0][1] };
  }
  const call = isFinalFunction(entries);
  return Object.fromEntries(entries.map(([key, item]) => [
    call && key === '@call' ? 'call' : key,
    normalizeFinalExpressions(item),
  ]));
}

function normalizeFinalNode(value: z.infer<typeof componentSchema>): A2UIRuntimeNodeInput {
  const { '@catalogId': catalog, '@accessibility': accessibility, '@metadata': metadata, ...node } = value;
  const normalized = componentSchema.parse({
    ...Object.fromEntries(Object.entries(node).map(([key, entry]) => [key, normalizeFinalExpressions(entry)])),
    ...(catalog === undefined ? {} : { catalogId: catalog }),
    ...(accessibility === undefined ? {} : { accessibility: normalizeFinalExpressions(accessibility) }),
  }, { error: validationMessage });
  // This renderer has no extension handlers. Validate the shape and leave the
  // contents out of both the live props and the data model.
  if (metadata !== undefined) finalMetadata.parse(metadata, { error: validationMessage });
  return normalizeNode(normalized);
}

function normalizeNode(value: z.infer<typeof componentSchema>): A2UIRuntimeNodeInput {
  const props: Record<string, unknown> = {};
  const slots: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (namedChildSlots.has(key)) slots[key] = entry;
    if (!commonComponentKeys.has(key)) props[key] = entry;
  }
  return {
    id: value.id,
    type: value.component,
    ...(value.catalogId === undefined ? {} : { catalog: value.catalogId }),
    ...(value.accessibility === undefined ? {} : { accessibility: value.accessibility }),
    ...(Object.hasOwn(value, 'child') ? { child: value.child } : {}),
    ...(Object.hasOwn(value, 'children') ? { children: value.children } : {}),
    slots,
    ...(Object.hasOwn(value, 'action') ? { action: value.action } : {}),
    props,
  };
}

function problems(issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[]): readonly A2UIProtocolProblem[] {
  return issues.map((issue) => ({
    path: `/${issue.path.map((part) => String(part).replaceAll('~', '~0').replaceAll('/', '~1')).join('/')}`,
    message: issue.message,
  }));
}

/** Parse and normalize supported wire versions without exposing an SDK type. */
function normalizeNodes(
  version: A2UIProtocolVersion,
  nodes: readonly z.infer<typeof componentSchema>[] = [],
): readonly A2UIRuntimeNodeInput[] {
  return nodes.map(version === '1.0' ? normalizeFinalNode : normalizeNode);
}

function normalizeCreate(
  message: Extract<A2UIAgentMessage, { createSurface: unknown }>,
): A2UIRuntimeOperation {
  const value = message.createSurface;
  return {
    kind: 'create',
    version: message.version,
    surfaceId: value.surfaceId,
    ...(value.catalogId === undefined ? {} : { catalog: value.catalogId }),
    sendData: value.sendDataModel ?? false,
    ...('theme' in value && value.theme !== undefined ? { theme: value.theme } : {}),
    nodes: normalizeNodes(message.version, 'components' in value ? value.components : []),
    data: 'dataModel' in value ? value.dataModel ?? {} : {},
  };
}

export function parseA2UIMessage(
  input: unknown,
  acceptedVersions: readonly A2UIProtocolVersion[] = [
    DEFAULT_A2UI_PROTOCOL_VERSION,
    'v0.9.1',
  ],
  maxValues: number = MAX_JSON_VALUES,
): A2UIProtocolParseResult {
  if (exceedsJsonValues(input, maxValues)) {
    return { success: false, problems: [{ path: '/', message: `message holds more than ${maxValues} values` }] };
  }
  const parsed = checkValue(a2uiAgentMessageSchema, input);
  if (!parsed.success) return { success: false, problems: problems(parsed.issues) };

  const message = parsed.data;
  if (!acceptedVersions.includes(message.version)) {
    return {
      success: false,
      problems: [{ path: '/version', message: `unsupported protocol version ${message.version}` }],
    };
  }

  try {
    return { success: true, operation: normalizeMessage(message) };
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    return { success: false, problems: problems(error.issues) };
  }
}

function normalizeMessage(message: A2UIAgentMessage): A2UIRuntimeOperation {
  if ('createSurface' in message) {
    return normalizeCreate(message);
  }

  if ('updateComponents' in message) {
    return {
      kind: 'nodes',
      version: message.version,
      surfaceId: message.updateComponents.surfaceId,
      nodes: normalizeNodes(message.version, message.updateComponents.components),
    };
  }

  if ('updateDataModel' in message) {
    const value = message.updateDataModel;
    const hasValue = Object.hasOwn(value, 'value');
    const shouldDelete = message.version === 'v1.0' || message.version === '1.0' ? value.value === null : !hasValue;
    return {
      kind: 'data',
      version: message.version,
      surfaceId: value.surfaceId,
      path: value.path ?? '/',
      delete: shouldDelete,
      ...(shouldDelete ? {} : { value: value.value }),
    };
  }

  if ('callFunction' in message) {
    return {
      kind: 'call',
      version: 'v1.0',
      functionCallId: message.functionCallId,
      wantResponse: message.wantResponse ?? false,
      call: {
        name: message.callFunction.call,
        args: message.callFunction.args ?? {},
        ...(message.callFunction.catalogId === undefined
          ? {}
          : { catalog: message.callFunction.catalogId }),
      },
    };
  }

  if ('actionResponse' in message) {
    const response = message.actionResponse;
    return {
      kind: 'action-response',
      version: 'v1.0',
      actionId: message.actionId,
      ...('error' in response ? { error: response.error } : { value: response.value }),
    };
  }

  return {
    kind: 'delete',
    version: message.version,
    surfaceId: message.deleteSurface.surfaceId,
  };
}

export type A2UIActionEnvelope = {
  readonly version: A2UIProtocolVersion;
  readonly action: {
    readonly name: string;
    readonly surfaceId: string;
    readonly sourceComponentId: string;
    readonly timestamp: string;
    readonly userMessage?: string;
    readonly context: Readonly<Record<string, unknown>>;
    readonly wantResponse?: boolean;
    readonly actionId?: string;
  };
};

/** Transport metadata is deliberately separate from the A2UI wire envelope. */
export type A2UIActionTransportMetadata = {
  readonly a2uiRendererDataModel: {
    readonly version: A2UIProtocolVersion;
    readonly surfaces: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  };
};

export function createA2UIActionEnvelope(input: {
  readonly version: A2UIProtocolVersion;
  readonly name: string;
  readonly surfaceId: string;
  readonly sourceComponentId: string;
  readonly timestamp: string;
  readonly userMessage?: string;
  readonly context: Readonly<Record<string, unknown>>;
  readonly wantResponse?: boolean;
  readonly actionId?: string;
}): A2UIActionEnvelope {
  return {
    version: input.version,
    action: {
      name: input.name,
      surfaceId: input.surfaceId,
      sourceComponentId: input.sourceComponentId,
      timestamp: input.timestamp,
      ...(input.userMessage === undefined ? {} : { userMessage: input.userMessage }),
      context: input.context,
      ...(input.wantResponse === undefined ? {} : { wantResponse: input.wantResponse }),
      ...(input.actionId === undefined ? {} : { actionId: input.actionId }),
    },
  };
}

export function createA2UIActionTransportMetadata(input: {
  readonly version: A2UIProtocolVersion;
  readonly surfaceId: string;
  readonly dataModel: Readonly<Record<string, unknown>>;
}): A2UIActionTransportMetadata {
  return {
    a2uiRendererDataModel: {
      version: input.version,
      surfaces: { [input.surfaceId]: input.dataModel },
    },
  };
}

export type A2UIFunctionResponseEnvelope = {
  readonly version: 'v1.0';
  readonly functionResponse: {
    readonly functionCallId: string;
    readonly call: string;
    readonly value: unknown;
  };
};

export function createA2UIFunctionResponseEnvelope(input: {
  readonly functionCallId: string;
  readonly call: string;
  readonly value: unknown;
}): A2UIFunctionResponseEnvelope {
  return {
    version: 'v1.0',
    functionResponse: {
      functionCallId: input.functionCallId,
      call: input.call,
      value: input.value,
    },
  };
}
