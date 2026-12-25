import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { checkValue } from '../check-value.js';
import { importSpecifier, type CatalogComponentRecord } from './catalog-document.js';
import { findComponent } from './lookup.js';
import { loadRuntimeCatalog } from './runtime-catalog.js';
import { htmlSnippet, litSnippet, effectSnippet } from './snippets.js';
import type { CatalogSource } from './source.js';
import { readString, type JsonObject, type ToolDefinition, type ToolOutcome } from './types.js';

/**
 * `generate_usage` (one entry, one mode, a ready-to-paste snippet) and
 * `add_component` (the same, planned or written into a consuming project —
 * `shadcn add`'s shape, over this catalog).
 */

const USAGE_MODES = ['html', 'lit', 'a2ui', 'effect'] as const;
type UsageMode = (typeof USAGE_MODES)[number];

const TOKENS_IMPORT_SPECIFIER = '@ahling_dev/agent-ui-tokens/root.css';

const ENTRY_AND_MODE: JsonObject = {
  name: { type: 'string', description: 'The entry name, e.g. "ToolCallCard".' },
  tag: { type: 'string', description: 'The custom-element tag, e.g. "aui-tool-call-card".' },
  props: { description: 'Props to render with. Defaults to the entry\'s own preview props, or {}.' },
  mode: { type: 'string', enum: [...USAGE_MODES] },
};

export const SCAFFOLDING_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'generate_usage',
    title: 'Generate a ready-to-paste usage snippet',
    description:
      'Generate one entry\'s usage in one delivery mode: "html" (controlled-mode markup), "lit" (a Lit html-tagged template), "a2ui" (a createSurface/updateComponents payload), or "effect" (scoped TypeScript mount). Props, when given, are validated against the entry\'s real schema first.',
    inputSchema: { type: 'object', properties: ENTRY_AND_MODE, required: ['mode'], additionalProperties: false },
    outputSchema: {
      type: 'object',
      properties: {
        tag: { type: 'string' },
        import: { type: 'string' },
        mode: { type: 'string' },
        snippet: { type: 'string' },
      },
      required: ['tag', 'import', 'mode'],
    },
  },
  {
    name: 'add_component',
    title: 'Add a component to a consuming project',
    description:
      'Plan (default) or apply (apply: true) adding one entry to a project: the import line for entryFile, the @ahling_dev/agent-ui-tokens/root.css stylesheet import if entryFile does not already have one, and the usage snippet. apply performs the writes idempotently, only inside projectDir, and never touches node_modules.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ENTRY_AND_MODE,
        projectDir: { type: 'string', description: 'Absolute path to the consuming project.' },
        entryFile: { type: 'string', description: 'Path, relative to projectDir, of the file to add the imports to. Defaults to "src/agent-ui.ts".' },
        apply: { type: 'boolean', description: 'Perform the writes. Defaults to false (plan only).' },
      },
      required: ['projectDir', 'mode'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: { tag: { type: 'string' }, applied: { type: 'boolean' } },
      required: ['tag', 'applied'],
    },
  },
];

function selectComponent(source: CatalogSource, args: JsonObject): CatalogComponentRecord | ToolOutcome {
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

function isOutcome(value: unknown): value is ToolOutcome {
  return typeof value === 'object' && value !== null && 'ok' in value;
}

function readMode(args: JsonObject): UsageMode | ToolOutcome {
  const mode = readString(args, 'mode');
  if (!mode || !USAGE_MODES.includes(mode as UsageMode)) {
    return { ok: false, invalidParams: true, message: `"mode" is required and must be one of ${USAGE_MODES.join(', ')}.` };
  }
  return mode as UsageMode;
}

/** One component node's props in the shape the A2UI protocol's `components` array carries them: `id`, `component`, then every prop inline (`componentSchema` in `packages/a2ui/src/protocol.ts` is `.passthrough()` for exactly this). */
function a2uiComponentNode(component: CatalogComponentRecord, props: Readonly<Record<string, unknown>>): JsonObject {
  const node: Record<string, unknown> = { id: 'root', component: component.name };
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) node[key] = value;
  }
  return node;
}

function a2uiPayload(source: CatalogSource, component: CatalogComponentRecord, props: Readonly<Record<string, unknown>>): JsonObject {
  const node = a2uiComponentNode(component, props);
  const surfaceId = `${component.tagName}-surface`;
  return {
    createSurface: {
      version: 'v1.0',
      createSurface: { surfaceId, catalogId: source.catalog.catalogId, components: [node] },
    },
    updateComponents: {
      version: 'v1.0',
      updateComponents: { surfaceId, components: [node] },
    },
  };
}

async function validateAgainstSchema(
  source: CatalogSource,
  component: CatalogComponentRecord,
  props: Readonly<Record<string, unknown>>,
): Promise<ToolOutcome | undefined> {
  const runtime = await loadRuntimeCatalog(source);
  const entry = runtime.get(component.name);
  if (!entry) return undefined;
  const result = checkValue(entry.props, props);
  if (result.success) return undefined;
  const issues = result.issues.map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`).join('; ');
  return { ok: false, invalidParams: true, message: `props do not satisfy "${component.name}"'s schema: ${issues}` };
}

function readProps(args: JsonObject): Readonly<Record<string, unknown>> | ToolOutcome {
  const props = args['props'];
  if (props === undefined) return {};
  if (typeof props !== 'object' || props === null || Array.isArray(props)) {
    return { ok: false, invalidParams: true, message: '"props" must be an object when given.' };
  }
  return props as Readonly<Record<string, unknown>>;
}

function snippetFor(mode: UsageMode, source: CatalogSource, component: CatalogComponentRecord, props: Readonly<Record<string, unknown>>): { readonly snippet?: string; readonly a2ui?: JsonObject } {
  if (mode === 'html') return { snippet: htmlSnippet(component, props) };
  if (mode === 'lit') return { snippet: litSnippet(component, props) };
  if (mode === 'effect') return { snippet: effectSnippet(component, props) };
  return { a2ui: a2uiPayload(source, component, props) };
}

async function generateUsage(source: CatalogSource, args: JsonObject): Promise<ToolOutcome> {
  const found = selectComponent(source, args);
  if (isOutcome(found)) return found;
  const mode = readMode(args);
  if (isOutcome(mode)) return mode;
  const props = readProps(args);
  if (isOutcome(props)) return props;
  const effectiveProps = Object.keys(props).length > 0 ? props : (found.preview?.props ?? {});
  if (Object.keys(props).length > 0) {
    const invalid = await validateAgainstSchema(source, found, effectiveProps);
    if (invalid) return invalid;
  }
  const rendered = snippetFor(mode, source, found, effectiveProps);
  return {
    ok: true,
    payload: {
      tag: found.tagName,
      import: importSpecifier(found),
      mode,
      ...(rendered.snippet !== undefined ? { snippet: rendered.snippet } : {}),
      ...(rendered.a2ui !== undefined ? rendered.a2ui : {}),
    },
  };
}

/** Resolves `entryFile` against `projectDir`, refusing anything that would escape it or reach into `node_modules`. */
function resolveInsideProject(projectDir: string, entryFile: string): string | ToolOutcome {
  if (!isAbsolute(projectDir)) {
    return { ok: false, invalidParams: true, message: '"projectDir" must be an absolute path.' };
  }
  if (isAbsolute(entryFile)) {
    return { ok: false, invalidParams: true, message: '"entryFile" must be relative to projectDir, not absolute.' };
  }
  const resolved = resolve(projectDir, entryFile);
  const rel = relative(projectDir, resolved);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    return { ok: false, invalidParams: true, message: `"entryFile" resolves outside projectDir: ${entryFile}` };
  }
  if (rel.split(sep).includes('node_modules')) {
    return { ok: false, invalidParams: true, message: '"entryFile" may not reach into node_modules.' };
  }
  return resolved;
}

const MARKER_START = (name: string) => `/* agent-ui-kit:add_component ${name} */`;
const MARKER_END = (name: string) => `/* agent-ui-kit:add_component ${name} end */`;

async function addComponent(source: CatalogSource, args: JsonObject): Promise<ToolOutcome> {
  const found = selectComponent(source, args);
  if (isOutcome(found)) return found;
  const mode = readMode(args);
  if (isOutcome(mode)) return mode;
  const props = readProps(args);
  if (isOutcome(props)) return props;
  const projectDir = readString(args, 'projectDir');
  if (!projectDir) return { ok: false, invalidParams: true, message: '"projectDir" is required.' };
  const entryFileArg = readString(args, 'entryFile') ?? 'src/agent-ui.ts';
  const resolved = resolveInsideProject(projectDir, entryFileArg);
  if (isOutcome(resolved)) return resolved;
  const apply = args['apply'] === true;

  const effectiveProps = Object.keys(props).length > 0 ? props : (found.preview?.props ?? {});
  if (Object.keys(props).length > 0) {
    const invalid = await validateAgainstSchema(source, found, effectiveProps);
    if (invalid) return invalid;
  }
  const rendered = snippetFor(mode, source, found, effectiveProps);
  const componentImportLine = `import '${importSpecifier(found)}';`;
  const existingText = existsSync(resolved) ? readFileSync(resolved, 'utf8') : '';
  const needsTokensImport = !existingText.includes(TOKENS_IMPORT_SPECIFIER);
  const tokensImportLine = `import '${TOKENS_IMPORT_SPECIFIER}';`;
  const needsComponentImport = !existingText.includes(componentImportLine);

  if (!apply) {
    return {
      ok: true,
      payload: {
        tag: found.tagName,
        applied: false,
        entryFile: resolved,
        plannedWrites: {
          importLine: componentImportLine,
          ...(needsTokensImport ? { tokensImportLine } : {}),
          ...(rendered.snippet !== undefined ? { snippet: rendered.snippet } : {}),
          ...(rendered.a2ui !== undefined ? { a2ui: rendered.a2ui } : {}),
        },
      },
    };
  }

  const changes: { readonly file: string; readonly action: 'created' | 'updated'; readonly description: string }[] = [];
  mkdirSync(dirname(resolved), { recursive: true });
  const linesToPrepend = [
    ...(needsTokensImport ? [tokensImportLine] : []),
    ...(needsComponentImport ? [componentImportLine] : []),
  ];
  const blockBody = rendered.snippet ?? JSON.stringify(rendered.a2ui, null, 2);
  const block = [MARKER_START(found.tagName), blockBody, MARKER_END(found.tagName)].join('\n');
  const blockPattern = new RegExp(
    `${MARKER_START(found.tagName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${MARKER_END(found.tagName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
  );

  let nextText: string;
  if (existingText === '') {
    nextText = `${[...linesToPrepend, '', block].join('\n')}\n`;
    changes.push({ file: resolved, action: 'created', description: `Created ${entryFileArg} with the imports and usage for ${found.tagName}.` });
  } else {
    let body = existingText;
    if (blockPattern.test(body)) {
      body = body.replace(blockPattern, block);
    } else {
      body = `${body.trimEnd()}\n\n${block}\n`;
    }
    if (linesToPrepend.length > 0) {
      body = `${linesToPrepend.join('\n')}\n${body}`;
    }
    nextText = body;
    changes.push({ file: resolved, action: 'updated', description: `Added the import${linesToPrepend.length > 1 ? 's' : ''} and usage for ${found.tagName} to ${entryFileArg}.` });
  }
  writeFileSync(resolved, nextText, 'utf8');

  return { ok: true, payload: { tag: found.tagName, applied: true, entryFile: resolved, changes } };
}

export const SCAFFOLDING_HANDLERS: Readonly<
  Record<string, (source: CatalogSource, args: JsonObject) => Promise<ToolOutcome>>
> = {
  generate_usage: generateUsage,
  add_component: addComponent,
};
