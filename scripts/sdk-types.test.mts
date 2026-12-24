import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from './package-config.mts';
import { SDK_TYPES_PATH, readSdkTypes, sdkTypes } from './sdk-types.mts';

const readDist = async (file: string) => JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/dist', file), 'utf8'));
const catalog = await readDist('catalog.json');
const contract = await readDist('sdk-contract.json');

test('the committed SDK types match the built catalog', async () => {
  const committed = (await readFile(SDK_TYPES_PATH, 'utf8')).replaceAll('\r\n', '\n');
  assert.ok(committed === await readSdkTypes(), 'packages/sdk types differ from the catalog. Run pnpm snapshot:sdk-types.');
});

test('catalog.json lists every prop the validator accepts, so no typed prop is missing', () => {
  for (const component of catalog.components) {
    const typed = component.properties.filter((property) => property.source === 'props').map((property) => property.name).sort();
    const { propsSchema } = contract.components.find((entry) => entry.name === component.name);
    assert.deepEqual(typed, Object.keys(propsSchema.properties ?? {}).sort(), component.name);
  }
});

test('only entries that accept children get a children argument, limited to usable slots', () => {
  const badge = catalog.components.find((component) => component.name === 'Badge');
  const entry = (name: string, extra: object) => ({ ...badge, name, ...extra });
  const text = sdkTypes({ components: [
    badge,
    entry('Open', { acceptsChildren: true }),
    entry('Closed', { acceptsChildren: true, slots: [] }),
    entry('Split', { acceptsChildren: true, slots: [{ name: 'primary' }, { name: 'outside-vocabulary' }] }),
  ] }, contract.namedSlots);
  assert.match(text, /readonly Badge: ComponentFactory<BadgeProps>;/);
  assert.match(text, /readonly Open: ContainerFactory<OpenProps>;/);
  assert.match(text, /readonly Closed: ContainerFactory<ClosedProps, never>;/);
  assert.match(text, /readonly Split: ContainerFactory<SplitProps, "primary">;/);
});

test('a description cannot close its own comment', () => {
  const badge = catalog.components.find((component) => component.name === 'Badge');
  const text = sdkTypes({ components: [{ ...badge, description: 'Ends */ early' }] }, []);
  assert.ok(!text.includes('Ends */ early'));
});
