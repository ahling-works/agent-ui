/**
 * Generates the React package's root module from the built catalog: one typed
 * component per catalog entry, over `createComponent`.
 *
 * The output lives in `packages/react/dist` only. Each wrapper imports its
 * element through the core package's per-component export, which resolves to
 * `dist/`, so a committed source copy could not typecheck on a clean checkout.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { readBuiltCatalog } from './catalog.mts';
import { REPO_ROOT } from './package-config.mts';

type BuiltComponent = Awaited<ReturnType<typeof readBuiltCatalog>>['components'][number];
type Catalog = { readonly components: readonly BuiltComponent[] };

const CORE = '@ahling_dev/agent-ui-core';

function doc(indent: string, text: string | undefined): string[] {
  if (!text) return [];
  return [`${indent}/** ${text.replaceAll('*/', '*\\/').replace(/\s+/g, ' ').trim()} */`];
}

function specifier(component: BuiltComponent): string {
  const folder = /^dist\/components\/([^/]+)\//.exec(component.modulePath)?.[1];
  if (!folder) throw new Error(`${component.name} has no component module path: ${component.modulePath}`);
  return `${CORE}/components/${folder}`;
}

function props(component: BuiltComponent): BuiltComponent['properties'] {
  return component.properties.filter((property) => property.source === 'props');
}

function propLines(component: BuiltComponent): string[] {
  return props(component).flatMap((property) => {
    // Every surface element starts in "ready"; the catalog requires the prop of
    // an agent's payload, where a missing state cannot be told from a lost one.
    const optional = !property.required || property.name === 'state';
    return [...doc('  ', property.description), `  readonly ${property.name}${optional ? '?' : ''}: ${property.type};`];
  });
}

function eventLines(component: BuiltComponent): string[] {
  return component.events.flatMap((event) => {
    const fields = event.detail.map((field) => `readonly ${JSON.stringify(field.name)}${field.required ? '' : '?'}: ${field.type}`);
    return [
      ...doc('  ', event.description),
      `  readonly on${event.name}?: ((event: CustomEvent<{ ${fields.join('; ')} }>) => void) | undefined;`,
    ];
  });
}

function declaration(component: BuiltComponent): string {
  const element = `import(${JSON.stringify(specifier(component))}).${component.name}`;
  return [
    `export interface ${component.name}Props {`,
    ...propLines(component),
    ...eventLines(component),
    '}',
    ...doc('', component.description),
    `export declare const ${component.name}: ForwardRefExoticComponent<${component.name}Props & HostProps & RefAttributes<${element}>>;`,
  ].join('\n');
}

function binding(component: BuiltComponent): string {
  const events = Object.fromEntries(component.events.map((event) => [`on${event.name}`, event.browserName]));
  return [
    `export const ${component.name} = /* @__PURE__ */ createComponent({`,
    `  tag: ${JSON.stringify(component.tagName)},`,
    `  load: () => import(${JSON.stringify(specifier(component))}),`,
    `  properties: ${JSON.stringify(props(component).map((property) => property.name))},`,
    `  events: ${JSON.stringify(events)},`,
    '});',
  ].join('\n');
}

export function reactBindings(catalog: Catalog): { readonly js: string; readonly dts: string } {
  const header = '// Generated from the component catalog by scripts/react-bindings.mts. Do not edit.';
  const js = [
    header,
    "import { createComponent } from './create-component.js';",
    "export { createComponent } from './create-component.js';",
    ...catalog.components.map(binding),
    '',
  ].join('\n');
  const dts = [
    header,
    "import type { ForwardRefExoticComponent, RefAttributes } from 'react';",
    "import type { HostProps } from './create-component.js';",
    "export { createComponent, type ComponentBinding, type HostProps } from './create-component.js';",
    ...catalog.components.map(declaration),
    '',
  ].join('\n');
  return { js, dts };
}

export async function writeReactBindings(catalog: Catalog): Promise<void> {
  const out = join(REPO_ROOT, 'packages/react/dist');
  const { js, dts } = reactBindings(catalog);
  await writeFile(join(out, 'index.js'), js, 'utf8');
  await writeFile(join(out, 'index.d.ts'), dts, 'utf8');
}
