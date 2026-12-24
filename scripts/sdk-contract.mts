/**
 * The language-neutral SDK contract: `dist/sdk-contract.json` and the fixtures
 * that prove an SDK honours it, `dist/sdk-conformance.json`.
 *
 * `catalog.json` spells each prop as TypeScript text, which only a TypeScript
 * compiler can check. This document carries the same schemas as JSON Schema, so
 * an SDK in any language can validate props and build the same payloads. Both
 * files are projections of the live registry. Nothing in them is hand-written
 * except the rejected compositions below.
 */
import { zodToJsonSchema } from 'zod-to-json-schema';
import type { CatalogEntry } from '../packages/core/src/manifest.ts';
import type * as RecipeModule from '../packages/core/src/recipes/index.ts';
import type { CompositionIssue, CompositionNode, Recipe } from '../packages/core/src/recipes/index.ts';
import type { readBuiltCatalog } from './catalog.mts';

type ZodTypeAny = CatalogEntry['props']['shape'][string];
type BuiltCatalog = Awaited<ReturnType<typeof readBuiltCatalog>>;
type BuiltComponent = BuiltCatalog['components'][number];
type Props = Record<string, unknown>;
type ContractOptions = {
  readonly a2uiVersion: string;
  readonly namedSlots: readonly string[];
  readonly limits: { readonly nodes: number; readonly depth: number };
};

export const SDK_CONTRACT_SCHEMA_VERSION = 1;

function innerSchemas(schema: ZodTypeAny): readonly (readonly [string, ZodTypeAny])[] {
  const def = schema._def;
  switch (schema.constructor.name) {
    case 'ZodOptional': case 'ZodNullable': case 'ZodDefault': case 'ZodCatch': case 'ZodReadonly':
      return [['', def.innerType]];
    case 'ZodBranded': return [['', def.type]];
    case 'ZodEffects': return [['', def.schema]];
    case 'ZodArray': return [['[]', def.type]];
    case 'ZodRecord': return [['{}', def.valueType]];
    case 'ZodObject': return Object.entries<ZodTypeAny>(def.shape()).map(([key, value]) => [`.${key}`, value] as const);
    case 'ZodUnion': return def.options.map((option: ZodTypeAny) => ['', option] as const);
    case 'ZodDiscriminatedUnion': return [...def.options.values()].map((option: ZodTypeAny) => ['', option] as const);
    case 'ZodIntersection': return [['', def.left], ['', def.right]];
    case 'ZodTuple': return def.items.map((item: ZodTypeAny) => ['[]', item] as const);
    default: return [];
  }
}

/**
 * The prop paths carrying a rule JSON Schema cannot express, such as "option
 * values are unique". An SDK that validates with the schema alone must say so
 * for these rather than report a clean result it did not earn.
 */
export function refinedPaths(schema: ZodTypeAny, path = '', seen: ReadonlySet<ZodTypeAny> = new Set()): readonly string[] {
  if (seen.has(schema)) return [];
  const next = new Set(seen).add(schema);
  const own = schema.constructor.name === 'ZodEffects' ? [path.replace(/^\./, '')] : [];
  const nested = innerSchemas(schema).flatMap(([segment, inner]) => refinedPaths(inner, path + segment, next));
  return [...new Set([...own, ...nested])].sort();
}

type StringCheck = { readonly kind: string; readonly value?: number };

/**
 * The pattern that stands in for a minimum length measured after `.trim()`.
 * JSON Schema measures the text as sent, so without it "   " passes a schema
 * that the catalog refuses.
 */
function trimmedMinimumPattern(checks: readonly StringCheck[]): string | undefined {
  const trimAt = checks.findLastIndex((check) => check.kind === 'trim');
  if (trimAt < 0) return undefined;
  const minimum = Math.max(0, ...checks.slice(trimAt).filter((check) => check.kind === 'min').map((check) => check.value ?? 0));
  if (minimum === 0) return undefined;
  return minimum === 1 ? '\\S' : `\\S[\\s\\S]{${minimum - 2},}\\S`;
}

function withTrimmedMinimum(schema: Record<string, unknown>, checks: readonly StringCheck[]): Record<string, unknown> {
  const pattern = trimmedMinimumPattern(checks);
  if (!pattern) return schema;
  // A string that already has a pattern keeps it, along with its type and description.
  return 'pattern' in schema ? { ...schema, allOf: [{ pattern }] } : { ...schema, pattern };
}

export function propsJsonSchema(schema: ZodTypeAny): Record<string, unknown> {
  const { $schema: _dialect, ...body } = zodToJsonSchema(schema, {
    target: 'jsonSchema7',
    $refStrategy: 'none',
    // Zod drops an undeclared key instead of rejecting the object.
    removeAdditionalStrategy: 'strict',
    postProcess: (converted, def) => {
      const { typeName, checks } = def as unknown as { readonly typeName: string; readonly checks?: readonly StringCheck[] };
      return converted && typeName === 'ZodString' ? withTrimmedMinimum(converted as Record<string, unknown>, checks ?? []) : converted;
    },
  }) as Record<string, unknown>;
  return body;
}

function entryLookup(entries: readonly CatalogEntry[]): (name: string) => CatalogEntry {
  const byName = new Map(entries.map((entry) => [entry.name, entry]));
  return (name) => {
    const entry = byName.get(name);
    if (!entry) throw new Error(`SDK contract: "${name}" is in catalog.json but not in the live registry.`);
    return entry;
  };
}

export function sdkContract(catalog: BuiltCatalog, entries: readonly CatalogEntry[], options: ContractOptions) {
  const { a2uiVersion, namedSlots, limits } = options;
  const entryFor = entryLookup(entries);
  return {
    schemaVersion: SDK_CONTRACT_SCHEMA_VERSION,
    jsonSchemaDialect: 'http://json-schema.org/draft-07/schema#',
    packageVersion: catalog.packageVersion,
    catalogId: catalog.catalogId,
    a2uiVersion,
    namedSlots: [...namedSlots],
    limits,
    components: catalog.components.map((component) => {
      const entry = entryFor(component.name);
      return {
        name: component.name,
        tagName: component.tagName,
        description: component.description,
        status: component.status,
        acceptsChildren: component.acceptsChildren,
        ...(component.slots ? { slots: component.slots } : {}),
        a2uiEligibility: component.a2uiEligibility,
        ...(component.whenToUse ? { whenToUse: component.whenToUse } : {}),
        ...(component.doNotUse ? { doNotUse: component.doNotUse } : {}),
        ...(component.alternatives ? { alternatives: component.alternatives } : {}),
        propsSchema: propsJsonSchema(entry.props),
        refinedPaths: refinedPaths(entry.props),
        preview: component.preview.props,
        events: component.events,
      };
    }),
  };
}

const text = (id: string, extra: Partial<CompositionNode> = {}): CompositionNode => ({ id, component: 'Text', props: { text: 'Hello', state: 'ready' }, ...extra });
const stack = (children: readonly CompositionNode[], extra: Partial<CompositionNode> = {}): CompositionNode => ({ id: 'root', component: 'Stack', props: { state: 'ready' }, children, ...extra });

/** One tree per way a composition can be wrong. The expected codes are computed, not typed. */
const REJECTED: readonly { readonly name: string; readonly root: CompositionNode }[] = [
  { name: 'unknown-component', root: stack([{ id: 'ghost', component: 'GhostCard', props: {} }]) },
  { name: 'duplicate-id', root: stack([text('same'), text('same')]) },
  { name: 'children-not-allowed', root: stack([text('leaf', { children: [text('inner')] })]) },
  { name: 'undeclared-slot', root: { id: 'root', component: 'Section', props: { state: 'ready' }, children: [text('item', { slot: 'secondary' })] } },
  { name: 'root-id', root: { ...stack([]), id: 'top' } },
  { name: 'root-slot', root: stack([], { slot: 'primary' }) },
  { name: 'invalid-props', root: stack([], { props: { state: 'sideways' } }) },
  { name: 'unknown-prop', root: stack([], { props: { state: 'ready', colour: 'red' } }) },
];

/** Renders with a warning. The undeclared props, two of them named like wire fields, must not reach any output. */
const UNDECLARED_PROPS: CompositionNode = stack([text('greeting')], {
  props: { state: 'ready', colour: 'red', component: 'GhostCard', children: ['missing'] },
});

const RECIPE = {
  schemaVersion: 1, name: 'release-approval', title: 'Release approval', summary: 'Approve or hold one release.',
  category: 'approvals', whenToUse: ['Use before a release.'], root: stack([text('greeting')]),
};
const token = (value: unknown, name = '--aui-color-accent') => ({ theme: { tokens: { [name]: value } } });

/** A recipe's look comes from a stranger's file. Each entry is one thing an SDK must keep, or refuse. */
const RECIPE_LOOKS: Readonly<Record<string, object>> = {
  'no-look': {},
  'theme-base-and-tokens': { theme: { base: 'dark', tokens: { '--aui-color-accent': '#6d28d9', '--aui-space-4': '18px' } } },
  'theme-empty': { theme: {} },
  'theme-no-tokens': { theme: { base: 'system', tokens: {} } },
  'theme-null': { theme: null },
  'theme-list': { theme: [] },
  'theme-unknown-base': { theme: { base: 'sepia' } },
  'theme-undeclared-key': { theme: { base: 'dark', css: 'x' } },
  'theme-too-many-tokens': { theme: { tokens: Object.fromEntries(Array.from({ length: 201 }, (_, index) => [`--aui-t${index}`, '1px'])) } },
  'token-functions': token('color-mix(in oklch, var(--aui-color-text) 20%, RGB(0 0 0 / 0.5))'),
  'token-quoted-font': token('"Inter", system-ui, sans-serif', '--aui-font-sans'),
  'token-longest': token('a'.repeat(400)),
  'token-too-long': token('a'.repeat(401)),
  'token-blank': token('  '),
  'token-number': token(4),
  'token-foreign-name': token('red', '--host-accent'),
  'token-name-in-capitals': token('red', '--aui-Accent'),
  'token-name-with-newline': token('red', '--aui-accent\n'),
  'token-url': token('url(https://example.com/a.png)'),
  'token-url-in-capitals': token('URL (a)'),
  'token-image-set': token('image-set("a.png" 1x)'),
  'token-host-reference': token('var(--host-image)'),
  'token-nested-host-reference': token('var(--aui-color-text, VAR( --host-image))'),
  'token-second-declaration': token('red; background: blue'),
  'token-open-bracket': token('rgb(0 0 0'),
  'token-early-close': token('red) (blue'),
  'token-open-quote': token('"Inter'),
  'token-quote-across-lines': token('"Inter\nDisplay"', '--aui-font-sans'),
  'token-comment': token('red /* note */'),
  'token-not-ascii': token('caf\u00e9'),
  'token-escape': token('\\75rl(a)'),
  'page-everything': { page: { title: '  Release  ', description: 'One release.', language: 'pt-BR', direction: 'rtl', image: 'https://example.com/a.png' } },
  'page-empty': { page: {} },
  'page-undeclared-key': { page: { script: 'x' } },
  'page-blank-title': { page: { title: ' \ufeff ' } },
  'page-title-longest-emoji': { page: { title: '\u{1f600}'.repeat(60) } },
  'page-title-too-long-emoji': { page: { title: `${'\u{1f600}'.repeat(60)}a` } },
  'page-description-too-long': { page: { description: 'a'.repeat(301) } },
  'page-language-sentence': { page: { language: 'English (US)' } },
  'page-language-with-newline': { page: { language: 'en\n' } },
  'page-direction-unknown': { page: { direction: 'up' } },
  'page-image-http': { page: { image: 'http://example.com/a.png' } },
  'page-image-with-space': { page: { image: 'https://example.com/a b.png' } },
  'page-image-with-quote': { page: { image: 'https://example.com/a"onerror' } },
};

/**
 * Props cases as edits to the entry's own preview, so 135 entries do not repeat
 * their fixtures. `valid` is what the live Zod schema answered.
 */
function propsCases(component: BuiltComponent, entry: CatalogEntry) {
  const base: Props = component.preview.props;
  const verdict = (props: Props) => entry.props.safeParse(props).success;
  const names = Object.keys(entry.props.shape);
  return [
    { valid: verdict(base) },
    { set: { notADeclaredProp: true }, valid: verdict({ ...base, notADeclaredProp: true }) },
    ...names.filter((name) => name in base).map((name) => {
      const { [name]: _omitted, ...rest } = base;
      return { omit: name, valid: verdict(rest) };
    }),
    ...names.filter((name) => typeof base[name] === 'string').map((name) => {
      const blank = { [name]: '   ' };
      return { set: blank, valid: verdict({ ...base, ...blank }) };
    }),
    ...names.map((name) => {
      const wrong = { [name]: { unexpected: { nested: true } } };
      return { set: wrong, valid: verdict({ ...base, ...wrong }) };
    }),
  ];
}

export function sdkConformance(
  catalog: BuiltCatalog,
  entries: readonly CatalogEntry[],
  recipes: readonly Recipe[],
  composition: Pick<typeof RecipeModule, 'compositionFromVariant' | 'parseCustomRecipe' | 'projectComposition' | 'validateComposition' | 'withSurfaceTheme'>,
) {
  const entryFor = entryLookup(entries);
  const describe = (issues: readonly CompositionIssue[]) => issues.map(({ code, severity, nodeId }) => ({ code, severity, nodeId }));
  const accept = (name: string, surfaceId: string, root: CompositionNode) => {
    const { html, uses, a2ui } = composition.projectComposition(root, entries, surfaceId);
    return { name, surfaceId, root, html, uses, a2ui };
  };
  const load = (name: string, look: object) => {
    const document = { ...RECIPE, ...look };
    const parsed = composition.parseCustomRecipe(document);
    if (!parsed.ok) return { name, document, valid: false };
    const { a2ui } = composition.projectComposition(parsed.value.root, entries, parsed.value.name);
    return { name, document, valid: true, saved: parsed.value, a2ui: composition.withSurfaceTheme(a2ui, parsed.value.theme) };
  };
  return {
    schemaVersion: SDK_CONTRACT_SCHEMA_VERSION,
    packageVersion: catalog.packageVersion,
    accepted: [
      ...recipes.flatMap((recipe) => recipe.variants.map((variant) =>
        accept(`${recipe.name}/${variant.name}`, recipe.name, composition.compositionFromVariant(variant, entries)))),
      accept('undeclared-props', 'undeclared-props', UNDECLARED_PROPS),
    ],
    rejected: REJECTED.map(({ name, root }) => ({
      name, root, issues: describe(composition.validateComposition(root, entries)),
    })),
    recipes: Object.entries(RECIPE_LOOKS).map(([name, look]) => load(name, look)),
    props: catalog.components.map((component) => ({
      component: component.name,
      cases: propsCases(component, entryFor(component.name)),
    })),
  };
}

export function stableSdkJson(document: unknown): string {
  return `${JSON.stringify(document)}\n`;
}
