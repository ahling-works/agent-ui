/**
 * Generates `packages/sdk/src/generated/components.ts`: one props interface and
 * one typed factory per catalog entry, from the built catalog.json.
 *
 * The file is committed because `pnpm typecheck` runs before a build on a clean
 * checkout. `sdk-types.test.mts` fails when it no longer matches the catalog;
 * refresh it with `pnpm snapshot:sdk-types`.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { readBuiltCatalog } from './catalog.mts';
import { REPO_ROOT } from './package-config.mts';

type BuiltComponent = Awaited<ReturnType<typeof readBuiltCatalog>>['components'][number];
type Catalog = { readonly components: readonly BuiltComponent[] };

export const SDK_TYPES_PATH = join(REPO_ROOT, 'packages/sdk/src/generated/components.ts');

function docComment(indent: string, ...lines: readonly (string | undefined)[]): string {
  const text = lines.filter((line) => line !== undefined).map((line) => line.replaceAll('*/', '*\\/').replace(/\s+/g, ' ').trim());
  if (text.length === 1) return `${indent}/** ${text[0]} */`;
  return [`${indent}/**`, ...text.map((line) => `${indent} * ${line}`), `${indent} */`].join('\n');
}

function propsInterface(component: BuiltComponent): string {
  const props = component.properties
    .filter((property) => property.source === 'props')
    .flatMap((property) => [
      docComment('  ', property.description),
      `  readonly ${property.name}${property.required ? '' : '?'}: ${property.type};`,
    ]);
  return [`export interface ${component.name}Props {`, ...props, '}'].join('\n');
}

/**
 * The slot argument of a container's factory type. An entry that declares no
 * slots at all accepts the whole vocabulary, because validation does too. A
 * declared slot outside the vocabulary cannot be written in a composition.
 */
function slotArgument(component: BuiltComponent, namedSlots: readonly string[]): string {
  if (!component.slots) return '';
  const usable = component.slots.map((slot) => slot.name).filter((name) => namedSlots.includes(name));
  return `, ${usable.map((name) => JSON.stringify(name)).join(' | ') || 'never'}`;
}

function factoryMember(component: BuiltComponent, namedSlots: readonly string[]): string {
  const type = component.acceptsChildren
    ? `ContainerFactory<${component.name}Props${slotArgument(component, namedSlots)}>`
    : `ComponentFactory<${component.name}Props>`;
  const doc = docComment(
    '  ',
    component.description,
    component.whenToUse && `Use when: ${component.whenToUse}`,
    component.doNotUse && `Do not use when: ${component.doNotUse}`,
    component.deprecated && `@deprecated Use ${component.deprecated.replacedBy}.`,
  );
  return `${doc}\n  readonly ${component.name}: ${type};`;
}

export function sdkTypes(catalog: Catalog, namedSlots: readonly string[]): string {
  const { components } = catalog;
  return `${[
    '// Generated from the component catalog by scripts/sdk-types.mts. Do not edit.',
    '// Refresh with `pnpm snapshot:sdk-types`.',
    "import type { ComponentFactory, ContainerFactory } from '../element.js';",
    '',
    ...components.map((component) => `${propsInterface(component)}\n`),
    '/** One typed factory per catalog entry. */',
    'export interface ComponentFactories {',
    ...components.map((component) => factoryMember(component, namedSlots)),
    '}',
    '',
    'export type ComponentName = keyof ComponentFactories;',
    '',
    'export const COMPONENT_NAMES: readonly ComponentName[] = [',
    ...components.map((component) => `  '${component.name}',`),
    '];',
  ].join('\n')}\n`;
}

/** The expected file, from the artifacts `pnpm build:packages` just wrote. */
export async function readSdkTypes(): Promise<string> {
  const readDist = async (file: string) => JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/dist', file), 'utf8'));
  const [catalog, contract] = await Promise.all([readDist('catalog.json'), readDist('sdk-contract.json')]);
  return sdkTypes(catalog, contract.namedSlots);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--write')) throw new Error('Usage: node scripts/sdk-types.mts --write');
  await writeFile(SDK_TYPES_PATH, await readSdkTypes(), 'utf8');
  console.log(`WROTE ${SDK_TYPES_PATH}`);
}
