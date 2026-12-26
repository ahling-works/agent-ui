import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from './package-config.mts';
import { reactBindings } from './react-bindings.mts';

const catalog = JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/dist/catalog.json'), 'utf8'));
const corePackage = JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/package.json'), 'utf8'));
const readDist = (file: string) => readFile(join(REPO_ROOT, 'packages/react/dist', file), 'utf8');

test('the built React module matches the built catalog', async () => {
  const { js, dts } = reactBindings(catalog);
  assert.ok(js === await readDist('index.js'), 'packages/react/dist/index.js differs from the catalog. Run pnpm build:packages.');
  assert.ok(dts === await readDist('index.d.ts'), 'packages/react/dist/index.d.ts differs from the catalog. Run pnpm build:packages.');
});

test('every catalog entry has one wrapper that imports a published core export', async () => {
  const js = await readDist('index.js');
  for (const component of catalog.components) {
    const match = new RegExp(`export const ${component.name} = [^;]*?import\\("@ahling_dev/agent-ui-core(/components/[^"]+)"\\)`).exec(js);
    assert.ok(match, `${component.name} has no wrapper`);
    assert.ok(corePackage.exports[`.${match[1]}`], `${component.name} imports an unpublished path ${match[1]}`);
  }
});

test('a wrapper types catalog events as handlers and leaves state optional', () => {
  const kanban = catalog.components.find((component) => component.name === 'Kanban');
  const { js, dts } = reactBindings({ components: [kanban] });
  assert.match(dts, /readonly onCardMove\?: \(\(event: CustomEvent<\{ readonly "cardId": string;/);
  assert.match(dts, /readonly state\?: /);
  assert.match(dts, /readonly label: string;/);
  assert.match(js, /"onCardMove":"aui-kanban-card-move-requested"/);
});
