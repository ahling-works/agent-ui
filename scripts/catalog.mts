import type { z } from 'zod';
import type { CatalogEntry } from '../packages/core/src/manifest.ts';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { COMPONENTS, PACKAGE_VERSION, REPO_ROOT } from './package-config.mts';
import { indexPresentations, validatePresentations } from './catalog-presentations.mts';
import agentPresentations from './catalog-presentations/agent.mts';
import controlsPresentations from './catalog-presentations/controls.mts';
import workspacePresentations from './catalog-presentations/workspace.mts';
import layoutAndStatePresentations from './catalog-presentations/layout-and-state.mts';
import workflowClinicalPresentations from './catalog-presentations/workflow-clinical.mts';
import workflowFinancePresentations from './catalog-presentations/workflow-finance.mts';
import workflowLegalPresentations from './catalog-presentations/workflow-legal.mts';
import workflowOfficePresentations from './catalog-presentations/workflow-office.mts';
import workflowOperationsPresentations from './catalog-presentations/workflow-operations.mts';

type SchemaDef = z.core.$ZodTypes['_zod']['def'];
type DefOf<Type extends SchemaDef['type']> = Extract<SchemaDef, { readonly type: Type }>;

function defOf(schema): SchemaDef | undefined {
  return schema?._zod?.def;
}

function unwrap(schema) {
  let current = schema;
  for (;;) {
    const def = defOf(current);
    if (def?.type !== 'optional' && def?.type !== 'nullable' && def?.type !== 'default') return current;
    current = def.innerType;
  }
}

function literalType(value) {
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return String(value);
  }
  return 'unknown';
}

function union(types) {
  return [...new Set(types)].sort().join(' | ');
}

type SpellInner = (schema: unknown) => string;

function objectText({ shape, catchall }: DefOf<'object'>, spell: SpellInner): string {
  const fields = Object.entries(shape as CatalogEntry['props']['shape'])
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([field, value]) => {
      const optional = value.safeParse(undefined).success ? '?' : '';
      return `readonly ${JSON.stringify(field)}${optional}: ${spell(value)}`;
    });
  // A loose object publishes that it takes other fields, or a typed caller could not send them.
  if (defOf(catchall)?.type === 'unknown') fields.push('readonly [field: string]: unknown');
  return `{ ${fields.join('; ')} }`;
}

function tupleText({ items, rest }: DefOf<'tuple'>, spell: SpellInner): string {
  return `readonly [${[...items.map(spell), ...(rest ? [`...${spell(rest)}[]`] : [])].join(', ')}]`;
}

const TYPE_TEXT: { readonly [Type in SchemaDef['type']]?: string | ((def: DefOf<Type>, spell: SpellInner) => string) } = {
  string: 'string',
  number: 'number',
  nan: 'number',
  bigint: 'bigint',
  boolean: 'boolean',
  date: 'Date',
  null: 'null',
  undefined: 'undefined',
  void: 'undefined',
  any: 'any',
  unknown: 'unknown',
  never: 'never',
  optional: ({ innerType }, spell) => union([spell(innerType), 'undefined']),
  default: ({ innerType }, spell) => union([spell(innerType), 'undefined']),
  nullable: ({ innerType }, spell) => union([spell(innerType), 'null']),
  catch: ({ innerType }, spell) => spell(innerType),
  readonly: ({ innerType }, spell) => spell(innerType),
  promise: ({ innerType }, spell) => `Promise<${spell(innerType)}>`,
  pipe: ({ out }, spell) => spell(out),
  lazy: ({ getter }, spell) => spell(getter()),
  enum: ({ entries }) => union(Object.values(entries).map(literalType)),
  literal: ({ values }) => union(values.map(literalType)),
  array: ({ element }, spell) => `readonly (${spell(element)})[]`,
  record: ({ valueType }, spell) => `Readonly<Record<string, ${spell(valueType)}>>`,
  object: objectText,
  union: ({ options }, spell) => union(options.map(spell)),
  intersection: ({ left, right }, spell) => `${spell(left)} & ${spell(right)}`,
  tuple: tupleText,
  map: ({ keyType, valueType }, spell) => `ReadonlyMap<${spell(keyType)}, ${spell(valueType)}>`,
  set: ({ valueType }, spell) => `ReadonlySet<${spell(valueType)}>`,
};

/** A deterministic TypeScript spelling for the Zod shapes in the public catalog. */
export function schemaTypeText(schema, ancestors = new Set()): string {
  const def = defOf(schema);
  if (!def || ancestors.has(schema)) return 'unknown';
  const text = TYPE_TEXT[def.type] as string | ((def: SchemaDef, spell: SpellInner) => string) | undefined;
  if (typeof text !== 'function') return text ?? 'unknown';
  const nextAncestors = new Set(ancestors).add(schema);
  return text(def, (inner) => schemaTypeText(inner, nextAncestors));
}

function unionKind(options): string {
  const kinds = new Set(options.map(schemaKind));
  return kinds.size === 2 && kinds.has('number') && kinds.has('string') ? 'string-or-number' : 'json';
}

export function schemaKind(schema): string {
  const def = defOf(unwrap(schema));
  switch (def?.type) {
    case 'string':
    case 'enum': return 'string';
    case 'number':
    case 'boolean': return def.type;
    case 'literal': return typeof def.values[0] === 'number' ? 'number' : 'string';
    case 'union': return unionKind(def.options);
    default: return 'json';
  }
}

/** Several values in one `z.literal([...])` are a choice too. It keeps their order, where `z.enum` puts number-like text such as '1' first. */
function choiceValues(def: SchemaDef | undefined): readonly unknown[] | undefined {
  if (def?.type === 'enum') return Object.values(def.entries);
  return def?.type === 'literal' && def.values.length > 1 ? def.values : undefined;
}

function schemaChoices(schema): readonly string[] | undefined {
  return choiceValues(defOf(unwrap(schema)))?.map(String).filter((choice) => schema.safeParse(choice).success);
}

const PRESENTATION_PROPS = new Set([
  'align', 'alignment', 'axis', 'columns', 'density', 'direction', 'displayMode',
  'emphasis', 'fit', 'gap', 'gutter', 'handleEdge', 'iconPlacement', 'justify',
  'layout', 'measure', 'min', 'minHeight', 'orientation', 'pad', 'padding',
  'placement', 'radius', 'ratio', 'shape', 'side', 'size', 'surface', 'tone',
  'variant', 'width', 'wrap',
]);

const COMPONENT_PRESENTATION = new Map([
  ['ChangePreview', 'mode'],
  ['Chart', 'kind'],
  ['DecisionLog', 'groupBy'],
  ['RenderedPageViewer', 'view'],
  ['Timeline', 'order'],
]);

const PRESENTATION_TOGGLES = new Set([
  'block', 'bordered', 'chevron', 'grow', 'inline', 'resizable', 'showCounts',
  'showValue', 'wide', 'wrap',
]);

function presentationValuesFor(entry: CatalogEntry, name: string) {
  const schema = entry.props.shape[name];
  if (!schema) return undefined;
  if (PRESENTATION_TOGGLES.has(name) && schemaKind(schema) === 'boolean') return [true, false];
  if (PRESENTATION_PROPS.has(name) || COMPONENT_PRESENTATION.get(entry.name) === name) return schemaChoices(schema);
  return undefined;
}

function presentationOptions(entry: CatalogEntry, preview: Readonly<Record<string, unknown>>) {
  return entry.elementProperties.flatMap(({ name }) => {
    const alternatives = presentationValuesFor(entry, name)?.filter((value) =>
      value !== preview[name] && entry.props.safeParse({ ...preview, [name]: value }).success,
    );
    return alternatives?.length ? [{ name, description: entry.props.shape[name].description, values: alternatives }] : [];
  });
}

function exampleMetadata(entry: CatalogEntry, authored: Parameters<typeof validatePresentations>[2]) {
  if (!entry.preview) throw new Error(`${entry.name} requires a curated preview to publish presentations`);
  const props = entry.props.parse(entry.preview.props);
  const presentation = presentationOptions(entry, props);
  const presentations = validatePresentations(entry, props, authored);
  const count = presentation.reduce((total, option) => total + option.values.length, presentations.length);
  if (count < 2) throw new Error(`${entry.name} requires at least two presentations`);
  return {
    preview: { props },
    ...(presentation.length ? { presentation } : {}),
    ...(presentations.length ? { presentations } : {}),
  };
}

function properties(schema, source) {
  if (!schema) return [];
  return Object.entries<CatalogEntry['props']['shape'][string]>(schema.shape).map(([name, value]) => ({
    name,
    source,
    kind: schemaKind(value),
    type: schemaTypeText(value),
    required: !value.safeParse(undefined).success,
    description: value.description,
  }));
}

function elementPropertyType(kind) {
  if (kind === 'string') return 'string';
  if (kind === 'number') return 'number';
  if (kind === 'boolean') return 'boolean';
  if (kind === 'string-or-number') return 'string | number';
  return 'unknown';
}

function elementProperties(entry, componentModule) {
  const constructor = componentModule?.[entry.name];
  const litProperties = constructor?.elementProperties;
  if (!(litProperties instanceof Map)) {
    throw new Error(`${entry.name} does not export a Lit class with elementProperties metadata`);
  }

  return entry.elementProperties.map((property) => {
    const propSchema = entry.props.shape[property.name];
    const personalizationSchema = entry.personalization?.shape[property.name];
    const schema = propSchema ?? personalizationSchema;
    const choices = schemaChoices(schema);
    const litProperty = litProperties.get(property.name);
    if (!litProperty || litProperty.state === true) {
      throw new Error(`${entry.name}.${property.name} is absent from its public Lit property metadata`);
    }
    const attribute =
      litProperty.attribute === false
        ? undefined
        : typeof litProperty.attribute === 'string'
          ? litProperty.attribute
          : property.name.toLowerCase();
    return {
      name: property.name,
      source: propSchema ? 'props' : personalizationSchema ? 'personalization' : 'controlled',
      kind: property.kind,
      type: schema ? schemaTypeText(schema) : elementPropertyType(property.kind),
      required: propSchema ? !propSchema.safeParse(undefined).success : false,
      description: schema?.description ?? property.description,
      ...(choices ? { choices } : {}),
      ...(attribute ? { attribute } : {}),
      ...(litProperty.reflect === true ? { reflects: true } : {}),
    };
  });
}

export async function readBuiltCatalog() {
  const componentModulesByClass = new Map();
  for (const component of COMPONENTS) {
    const modulePath = join(
      REPO_ROOT,
      'packages',
      'core',
      'dist',
      'components',
      component,
      `${component}.js`,
    );
    const componentModule = await import(pathToFileURL(modulePath).href);
    for (const [exportName, value] of Object.entries(componentModule)) {
      if (typeof value === 'function' && 'elementProperties' in value && value.elementProperties instanceof Map) {
        if (componentModulesByClass.has(exportName)) {
          throw new Error(`Duplicate built Lit class export ${exportName}`);
        }
        componentModulesByClass.set(exportName, { component, componentModule });
      }
    }
  }

  const core = await import(
    pathToFileURL(join(REPO_ROOT, 'packages', 'core', 'dist', 'index.js')).href
  );
  const registered: readonly CatalogEntry[] = core.getCatalog();
  const entries = [...registered].sort((left, right) => left.name.localeCompare(right.name));
  const authored = indexPresentations(entries, [
    agentPresentations, controlsPresentations, workspacePresentations, layoutAndStatePresentations,
    workflowClinicalPresentations, workflowFinancePresentations, workflowLegalPresentations,
    workflowOfficePresentations, workflowOperationsPresentations,
  ]);
  const seenBrowserEvents = new Set();

  const components = entries.map((entry) => {
    const built = componentModulesByClass.get(entry.name);
    if (!built) throw new Error(`${entry.name} has no built Lit class export for ${entry.tagName}`);
    return {
      name: entry.name,
      tagName: entry.tagName,
      modulePath: `dist/components/${built.component}/${built.component}.js`,
      acceptsChildren: entry.acceptsChildren,
      ...(entry.slots ? { slots: entry.slots.map((slot) => ({ ...slot })) } : {}),
      // Public prose for browser, declarative and optional generated adapters.
      description: entry.description,
      // Lifecycle status, defaulted here rather than left absent: a consumer
      // reading catalog.json should not have to know that silence means
      // stable.
      status: entry.status ?? 'stable',
      // Explicit for agent-facing consumers: omission in the source manifest
      // means controlled-only, but serialized catalogs should not require a
      // second implementation of that security default. This shape also covers
      // the narrower "emit only when set" form: every value that form emits,
      // this one emits too.
      a2uiEligibility: entry.a2uiEligibility ?? 'controlled-only',
      // Model-facing selection metadata. Optional in the manifest and optional
      // here — an absent key means the entry publishes no guidance, which is
      // not the same as publishing empty guidance.
      ...(entry.whenToUse ? { whenToUse: entry.whenToUse } : {}),
      ...(entry.doNotUse ? { doNotUse: entry.doNotUse } : {}),
      ...(entry.alternatives ? { alternatives: [...entry.alternatives] } : {}),
      // The state vocabulary and its copy. A consumer that renders a surface has
      // to know the five designed states exist and what each one says; without
      // this it can only guess, or hardcode strings that then drift from the
      // component's own voice rules (assertStateCopy).
      states: Object.fromEntries(
        Object.entries(entry.states).map(([state, copy]) => [
          state,
          { title: copy.title, detail: copy.detail, action: copy.action },
        ]),
      ),
      // The CSS Shadow Parts contract is protocol-neutral public styling data.
      parts: [...entry.parts],
      properties: elementProperties(entry, built.componentModule),
      events: Object.entries(entry.events).map(([name, event]) => {
        if (!seenBrowserEvents.add(event.browserName)) {
          throw new Error(`Duplicate catalog browser event ${event.browserName}`);
        }
        return {
          name,
          browserName: event.browserName,
          description: event.description,
          detail: properties(event.detail, 'event'),
        };
      }),
      // U-042: the one worked example each entry already declares for its own
      // preview and visual tooling, parsed through the entry's own schema so
      // what ships is a value the props contract accepted -- not prose about
      // one. A consumer that can read the schema still cannot see how the
      // correlated fields line up (DataGrid row keys matching column keys,
      // Timeline ids matching its events); this is the only place that
      // relationship is expressed as data. Absent for an entry that declares
      // no preview: an omitted key means "no worked example", which is not the
      // same as an empty one.
      ...exampleMetadata(entry, authored.get(entry.name) ?? []),
      // The whole deprecation, window included: replacedBy alone tells a
      // consumer what to move to but not by when.
      ...(entry.deprecated
        ? {
            deprecated: {
              replacedBy: entry.deprecated.replacedBy,
              since: entry.deprecated.since,
              removeAfter: entry.deprecated.removeAfter,
            },
          }
        : {}),
    };
  });

  if (components.length !== COMPONENTS.length) {
    throw new Error(
      `Built catalog has ${components.length} entries; expected ${COMPONENTS.length}.`,
    );
  }

  return {
    schemaVersion: 1,
    packageVersion: PACKAGE_VERSION,
    catalogId: core.CATALOG_ID,
    components,
  };
}

export function stableCatalogJson(catalog) {
  return `${JSON.stringify(catalog, null, 2)}\n`;
}
