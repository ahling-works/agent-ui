import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from './package-config.mts';

const readDist = async (file: string) => JSON.parse(await readFile(join(REPO_ROOT, 'packages/core/dist', file), 'utf8'));
const contract = await readDist('sdk-contract.json');
const conformance = await readDist('sdk-conformance.json');
const catalog = await readDist('catalog.json');
const recipes = await readDist('recipes.json');

test('the contract covers every catalog entry with an object schema', () => {
  assert.deepEqual(contract.components.map((entry) => entry.name), catalog.components.map((entry) => entry.name));
  for (const entry of contract.components) assert.equal(entry.propsSchema.type, 'object', entry.name);
});

test('the contract names every rule JSON Schema cannot express', () => {
  const refined = (name: string) => contract.components.find((entry) => entry.name === name).refinedPaths;
  assert.deepEqual(refined('Combobox'), ['result.options', 'result.options[].value']);
  assert.deepEqual(refined('Badge'), []);
});

test('the fixtures match the payload every shipped variant publishes', () => {
  const accepted = new Map<string, { a2ui: unknown }>(conformance.accepted.map((entry) => [entry.name, entry]));
  for (const recipe of recipes.recipes) {
    for (const variant of recipe.variants) {
      assert.deepEqual(accepted.get(`${recipe.name}/${variant.name}`)?.a2ui, variant.a2ui);
    }
  }
});

test('each rejected fixture fails for the reason it is named after', () => {
  const codes = Object.fromEntries(conformance.rejected.map((entry) => [entry.name, entry.issues.map((issue) => issue.code)]));
  assert.deepEqual(codes, {
    'unknown-component': ['unknown-component'],
    'duplicate-id': ['duplicate-id'],
    'children-not-allowed': ['children-not-allowed'],
    'undeclared-slot': ['unknown-slot'],
    'root-id': ['root-id'],
    'root-slot': ['unknown-slot'],
    'invalid-props': ['invalid-props'],
    'unknown-prop': ['unknown-prop'],
  });
});

test('props fixtures carry both verdicts for almost every entry', () => {
  const verdicts = conformance.props.flatMap((entry) => entry.cases.map((item) => item.valid));
  assert.ok(verdicts.filter(Boolean).length > 100);
  assert.ok(verdicts.filter((valid) => !valid).length > 1000);
});
