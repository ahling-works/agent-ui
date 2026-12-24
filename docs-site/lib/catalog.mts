/**
 * Loads the facts the docs are built from. Nothing in this directory ever
 * hand-writes a component's tag name, prop, event, part or description.
 *
 * The protocol-neutral catalog is the public documentation authority. The
 * registered runtime supplies preview-only facts.
 *
 * 1. `packages/core/dist/catalog.json` -- the protocol-neutral published machine
 *    contract. It carries `schemaVersion`, `packageVersion`, `catalogId` and,
 *    per component, `tagName`, `acceptsChildren`, props, browser events,
 *    descriptions, parts and state copy. It contains no adapter-specific
 *    callback, event-args, alias or parameter names.
 *
 * 2. The REGISTERED catalog -- what `getCatalog()` returns once every built
 *    component module in `packages/core/dist/components/` has been imported
 *    for its `registerComponent(...)` side effect. That object carries
 *    runtime-only facts such as `preview`/`props`, which is where the live
 *    examples' payloads come from -- the same `previewPayload()`
 *    rule `tools/preview-payload.ts` applies, so a docs example and a visual
 *    baseline mount identical data.
 *
 * If the runtime load fails for any reason the build still succeeds: every
 * runtime-only field degrades to `null` and the pages say so in place.
 */

import { readFile } from 'node:fs/promises';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CatalogComponentRecord } from '../../packages/core/src/mcp-server/catalog-document.ts';

export function componentSearchKeywords(component: Pick<CatalogComponentRecord, 'whenToUse' | 'presentations'>): string {
  const presets = (component.presentations ?? []).flatMap(({ label, description }) => [label, description]);
  return [component.whenToUse, ...presets].join(' ').trim();
}

/**
 * Registers a DOM on `globalThis` so the built Lit components can be
 * imported in Node.
 *
 * The component bundles call `customElements.define()` and build
 * `CSSStyleSheet`s at module scope, so importing one into a bare Node
 * process throws before it can register anything (`Document is not defined`,
 * from `@lit/reactive-element`'s `css-tag.js`). happy-dom is already this
 * repo's test DOM -- the a11y guards and the catalog snapshot generator both
 * run the real components under it -- so using it here means the docs read
 * the same registered catalog those guards assert against, not a second
 * approximation of it.
 *
 * Copying every own property rather than a hand-listed set is deliberate:
 * a listed set is a guess about which globals Lit and the components touch,
 * and the failure mode of guessing wrong is a `ReferenceError` at import
 * time for whichever component happens to use the one that was missed.
 * Node's own globals are left alone -- overwriting `process` or `fetch`
 * would break the generator itself, not the components.
 */
async function installDomGlobals(repoRoot) {
  const happyDom = await import(
    pathToFileURL(join(repoRoot, 'node_modules/happy-dom/lib/index.js')).href
  );
  const win = new happyDom.Window({ url: 'https://docs.localhost/' });
  const nodeOwned = new Set([
    'global',
    'globalThis',
    'process',
    'Buffer',
    'console',
    'fetch',
    'Headers',
    'Request',
    'Response',
    'FormData',
    'Blob',
    'File',
    'URL',
    'URLSearchParams',
    'AbortController',
    'AbortSignal',
    'TextEncoder',
    'TextDecoder',
    'queueMicrotask',
    'setTimeout',
    'clearTimeout',
    'setInterval',
    'clearInterval',
    'performance',
    'crypto',
    'structuredClone',
    'WebAssembly',
  ]);

  for (const key of Object.getOwnPropertyNames(win)) {
    if (nodeOwned.has(key) || key in globalThis) continue;
    try {
      Object.defineProperty(globalThis, key, {
        value: win[key],
        writable: true,
        configurable: true,
      });
    } catch {
      // A non-configurable global we cannot shadow. Skip it rather than
      // abort: the caller degrades to JSON-only facts if a component then
      // fails to import, which is a better outcome than no docs at all.
    }
  }
  globalThis.window = win;
  globalThis.document = win.document;
  return win;
}

/**
 * Every built component directory -- the same walk `tools/visual/page.ts`
 * does over `packages/core/src/components`, pointed at `dist` because that
 * is what both this generator and the browser bundle actually load. A
 * component added later is picked up with nothing to edit here.
 */
export function findComponentModules(repoRoot) {
  const dir = join(repoRoot, 'packages/core/dist/components');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(
      (entry) =>
        statSync(join(dir, entry)).isDirectory() && existsSync(join(dir, entry, `${entry}.js`)),
    )
    .sort();
}

/** Reads the published machine contract. */
async function readCatalogJson(repoRoot) {
  const path = join(repoRoot, 'packages/core/dist/catalog.json');
  if (!existsSync(path)) {
    throw new Error(
      `docs-site: ${path} is missing. Run \`node ./scripts/build-packages.mts\` first -- ` +
        'the docs are generated from the catalog, so there is nothing to generate without it.',
    );
  }
  return JSON.parse(await readFile(path, 'utf8'));
}

/**
 * The committed accessibility report — `tools/guards/a11y-report.json`,
 * written by `pnpm snapshot:a11y` from the same sweep the a11y gate runs.
 *
 * Read as an artifact rather than recomputed here: the docs site must publish
 * the evidence a guard produced, not a second, unguarded opinion about it.
 * `tools/guards/a11y-report.test.ts` is what keeps it current; if the file is
 * missing the pages say so in place rather than inventing a status.
 */
async function readOptionalA11yReport(repoRoot) {
  const path = join(repoRoot, 'tools/guards/a11y-report.json');
  if (!existsSync(path)) return null;
  return JSON.parse(await readFile(path, 'utf8'));
}



/**
 * Imports every built component for its registration side effect and returns
 * what `getCatalog()` then holds, keyed by name.
 *
 * Also computes each entry's preview payload here rather than in the browser
 * bundle, applying the same rule as `tools/preview-payload.ts`: a curated
 * `preview` parsed through the entry's own Zod schema when the entry has
 * one, the schema-derived `samplePayload()` otherwise. Doing it at build
 * time means the payload is inert JSON on the page -- the example markup can
 * be shown as "Code" without the docs having to re-derive it, and the two
 * cannot disagree.
 */

/**
 * Play-with-it controls, derived from each entry's own Zod schemas so the
 * playground offers exactly the values the schema accepts: an enum becomes a
 * select over its members, a boolean a checkbox, a number or string an input,
 * anything structured a JSON editor. Wrappers (optional, default, nullable,
 * pipes) are seen through; a wrapper this does not know falls back to the
 * JSON editor rather than hiding the prop.
 */
const defOf = (schema) => schema?._zod?.def;
const WRAPPERS = new Set(['optional', 'nullable', 'default', 'catch']);

function unwrapZod(schema) {
  let current = schema;
  for (;;) {
    const def = defOf(current);
    if (WRAPPERS.has(def?.type)) current = def.innerType;
    else if (def?.type === 'pipe') current = def.in;
    else return current;
  }
}

function unionControl(options) {
  const members = options.map((option) => defOf(unwrapZod(option)));
  if (members.every((member) => member?.type === 'literal')) {
    return { control: 'enum', options: members.map((member) => member.values[0]) };
  }
  return { control: members.some((member) => member?.type === 'string' || member?.type === 'number') ? 'string' : 'json' };
}

function controlOf(def) {
  switch (def?.type) {
    case 'enum': return { control: 'enum', options: Object.values(def.entries) };
    case 'literal': return { control: 'enum', options: [...def.values] };
    case 'union': return unionControl(def.options);
    case 'boolean':
    case 'number':
    case 'string': return { control: def.type };
    default: return { control: 'json' };
  }
}

function controlFor(name, schema, source) {
  const required = !['optional', 'default', 'nullable'].includes(defOf(schema)?.type);
  return { name, source, ...controlOf(defOf(unwrapZod(schema))), required };
}

function controlsOf(entry) {
  const props = Object.entries(entry.props?.shape ?? {}).map(([name, schema]) => controlFor(name, schema, 'props'));
  const personalization = entry.personalization
    ? Object.entries(entry.personalization.shape ?? {}).map(([name, schema]) => controlFor(name, schema, 'personalization'))
    : [];
  return [...props, ...personalization];
}

async function readRegisteredCatalog(repoRoot) {
  await installDomGlobals(repoRoot);

  const core = await import(
    pathToFileURL(join(repoRoot, 'packages/core/dist/index.js')).href
  );
  for (const name of findComponentModules(repoRoot)) {
    await import(
      pathToFileURL(join(repoRoot, `packages/core/dist/components/${name}/${name}.js`)).href
    );
  }
  const a2ui = await import(
    pathToFileURL(join(repoRoot, 'packages/a2ui/dist/index.js')).href
  );

  const byName = new Map();
  for (const entry of core.getCatalog()) {
    byName.set(entry.name, {
      attributes: attributeMap(entry.tagName),
      description: entry.description ?? null,
      parts: Array.isArray(entry.parts) ? [...entry.parts] : null,
      states: entry.states ?? null,
      personalization: entry.personalization ? Object.keys(entry.personalization.shape) : null,
      hasCuratedPreview: Boolean(entry.preview),
      previewProps: entry.preview
        ? entry.props.parse(entry.preview.props)
        : a2ui.samplePayload(entry.props),
      deprecated: entry.deprecated ?? null,
      controls: controlsOf(entry),
    });
  }

  return {
    byName,
    surfaceStates: [...core.SURFACE_STATES],
    requiredStates: [...core.REQUIRED_STATES],
    catalogId: core.CATALOG_ID,
  };
}

/**
 * The real HTML attribute behind each Lit property, read off the registered
 * custom-element class.
 *
 * This is the one fact an HTML usage snippet needs that neither the JSON nor
 * the catalog entry carries, and it is emphatically not derivable by
 * convention: `beforeText` is the attribute `before`, `errorText` is
 * `errortext`, and `statusCopy` is `status-copy`. A docs page that
 * kebab-cased the property name would print three attributes that silently
 * do nothing. Lit's own `elementProperties` is the authority, so the snippet
 * follows a rename in the component the moment the component is rebuilt.
 *
 * Properties declared `attribute: false` are reactive internal state, not
 * public API -- they are recorded as property-only so a caller is never told
 * to set them from markup.
 */
function attributeMap(tagName) {
  const ctor = globalThis.customElements?.get(tagName);
  const declared = ctor && 'elementProperties' in ctor ? ctor.elementProperties : undefined;
  if (!(declared instanceof Map)) return null;

  const map = {};
  for (const [key, options] of declared) {
    const name = String(key);
    if (options?.attribute === false) {
      map[name] = { attribute: null, type: null };
      continue;
    }
    map[name] = {
      attribute: typeof options?.attribute === 'string' ? options.attribute : name.toLowerCase(),
      type: options?.type?.name ?? null,
    };
  }
  return map;
}

/**
 * The merged model every page is rendered from.
 *
 * `gaps` is a first-class output, not a log line. A component reaching the
 * docs without a description or with an undocumented prop is a real defect
 * in the catalog -- `catalog-conformance` exists to stop exactly that -- and
 * a docs build that silently papered over it would be the thing that let it
 * ship. The build prints the list and the pages show it in place.
 */
function describeFieldGaps(gaps, published) {
  for (const property of published.properties) {
    if (!property.description || !property.description.trim()) {
      gaps.push({
        component: published.name,
        kind: 'property description',
        detail: property.name,
      });
    }
  }
  for (const event of published.events ?? []) {
    if (!event.description || !event.description.trim()) {
      gaps.push({ component: published.name, kind: 'event description', detail: event.name });
    }
    for (const field of event.detail ?? []) {
      if (!field.description || !field.description.trim()) {
        gaps.push({
          component: published.name,
          kind: 'event detail description',
          detail: `${event.name}.${field.name}`,
        });
      }
    }
  }
}

function describeGaps(gaps, published, live, description, parts) {
  if (!description) {
    gaps.push({ component: published.name, kind: 'description', detail: 'no description' });
  }
  if (!parts || parts.length === 0) {
    gaps.push({
      component: published.name,
      kind: 'parts',
      detail: parts ? 'declares no parts' : 'no parts published',
    });
  }
  describeFieldGaps(gaps, published);
  if (live && !live.hasCuratedPreview) {
    gaps.push({
      component: published.name,
      kind: 'preview',
      detail: 'renders schema-derived placeholder data',
    });
  }
}

export async function loadDocsModel(repoRoot) {
  const catalog = await readCatalogJson(repoRoot);
  const a11y = await readOptionalA11yReport(repoRoot);

  let runtime = null;
  let runtimeError = null;
  try {
    runtime = await readRegisteredCatalog(repoRoot);
  } catch (error) {
    runtimeError = error instanceof Error ? error.message : String(error);
  }

  const gaps = [];
  const components = catalog.components.map((published) => {
    const live = runtime?.byName.get(published.name) ?? null;

    const description = published.description ?? live?.description ?? null;
    const descriptionSource = published.description
      ? 'catalog.json'
      : live?.description
        ? 'registered catalog'
        : null;

    const parts = published.parts ?? live?.parts ?? null;
    const partsSource = published.parts
      ? 'catalog.json'
      : live?.parts
        ? 'registered catalog'
        : null;

    describeGaps(gaps, published, live, description, parts);

    return {
      ...published,
      slug: published.tagName,
      description,
      descriptionSource,
      parts,
      partsSource,
      states: published.states ?? live?.states ?? null,
      statesSource: published.states ? 'catalog.json' : live?.states ? 'registered catalog' : null,
      personalization: live?.personalization ?? null,
      attributes: live?.attributes ?? null,
      previewProps: live?.previewProps ?? null,
      controls: live?.controls ?? null,
      hasCuratedPreview: live?.hasCuratedPreview ?? false,
      deprecated: live?.deprecated ?? null,
    };
  });

  // Fields the PUBLISHED contract does not carry at all, as distinct from
  // fields nothing carries. A field only the registered catalog knows is not
  // a hole in the docs -- the pages show it -- but it IS a hole in the file
  // every other language generates from, and calling those two the same
  // thing is how the second one stays invisible.
  const contractGaps = ['description', 'parts', 'states'].filter((field) =>
    catalog.components.every((component) => component[field] === undefined),
  );

  return {
    schemaVersion: catalog.schemaVersion,
    packageVersion: catalog.packageVersion,
    catalogId: catalog.catalogId,
    components,
    contractGaps,
    surfaceStates: runtime?.surfaceStates ?? null,
    requiredStates: runtime?.requiredStates ?? null,
    runtimeAvailable: Boolean(runtime),
    runtimeError,
    a11y,
    gaps,
  };
}
