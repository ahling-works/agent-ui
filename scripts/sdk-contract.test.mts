import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import * as z from 'zod';
import { REPO_ROOT } from './package-config.mts';
import { propsJsonSchema, refinedPaths } from './props-json-schema.mts';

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

test('a minimum length measured after trimming survives as a pattern', () => {
  const schema = (name: string) => contract.components.find((entry) => entry.name === name).propsSchema.properties;
  assert.equal(schema('Heading').text.pattern, '\\S');
  const option = schema('Combobox').result.anyOf[2].properties.options.items.properties;
  assert.equal(option.label.pattern, '\\S');
  assert.equal(option.value.pattern, undefined, 'not trimmed before it is measured');
  const title = schema('TaskEditor').board.properties.tasks.items.properties.title;
  assert.equal(title.type, 'string');
  assert.deepEqual(title.allOf, [{ pattern: '\\S' }], 'a string with its own pattern keeps it');
  const blank = conformance.props.find((entry) => entry.component === 'Heading').cases.find((item) => item.set?.text === '   ');
  assert.equal(blank.valid, false);
});

test('an undeclared prop never reaches a payload', () => {
  const fixture = conformance.accepted.find((entry) => entry.name === 'undeclared-props');
  assert.deepEqual(fixture.a2ui.updateComponents.updateComponents.components[0], {
    id: 'root', component: 'Stack', state: 'ready', children: ['greeting'],
  });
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

test('each recipe look is kept or refused as its name says', () => {
  const kept = conformance.recipes.filter((entry) => entry.valid).map((entry) => entry.name);
  assert.deepEqual(kept, [
    'no-look', 'theme-base-and-tokens', 'theme-empty', 'theme-no-tokens', 'token-functions', 'token-quoted-font', 'token-longest',
    'page-everything', 'page-empty', 'page-title-longest-emoji',
  ]);
  assert.equal(conformance.recipes.length - kept.length, 34);
  const themed = conformance.recipes.find((entry) => entry.name === 'theme-base-and-tokens');
  assert.deepEqual(themed.a2ui.createSurface.createSurface.theme, themed.document.theme);
});

test('props fixtures carry both verdicts for almost every entry', () => {
  const verdicts = conformance.props.flatMap((entry) => entry.cases.map((item) => item.valid));
  assert.ok(verdicts.filter(Boolean).length > 100);
  assert.ok(verdicts.filter((valid) => !valid).length > 1000);
});

test('a schema is written the way the published contract spells it', () => {
  const schema = z.object({
    size: z.literal(['4', '2']).describe('How large.'),
    note: z.string().nullable().optional(),
    count: z.number().int().min(1).default(3),
    rows: z.array(z.union([z.string(), z.number()])).max(2),
    extra: z.record(z.string(), z.boolean()).optional(),
  }).strict();
  assert.deepEqual(propsJsonSchema(schema), {
    type: 'object',
    properties: {
      size: { type: 'string', enum: ['4', '2'], description: 'How large.' },
      note: { type: ['string', 'null'] },
      count: { type: 'integer', minimum: 1, default: 3 },
      rows: { type: 'array', items: { type: ['string', 'number'] }, maxItems: 2 },
      extra: { type: 'object', additionalProperties: { type: 'boolean' } },
    },
    required: ['size', 'rows'],
    additionalProperties: false,
  });
});

test('a rule JSON Schema cannot carry is named or refused, never dropped', () => {
  const schema = z.object({ rows: z.array(z.string().refine((text) => text !== 'x')) });
  assert.deepEqual(refinedPaths(schema), ['rows[]']);
  assert.throws(() => propsJsonSchema(z.object({ at: z.number().multipleOf(5) })), /no JSON Schema spelling for the check "multiple_of"/);
  assert.throws(() => propsJsonSchema(z.object({ at: z.date() })), /no JSON Schema spelling for "date"/);
  assert.throws(() => propsJsonSchema(z.object({ at: z.email() })), /no JSON Schema spelling for the string format "email"/);
});
