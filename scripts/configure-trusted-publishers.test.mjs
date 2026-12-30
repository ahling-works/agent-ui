import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configure, selection, trustArgs } from './configure-trusted-publishers.mjs';
import { PACKAGES } from './package-config.mts';

const names = PACKAGES.map(pkg => pkg.name);
const [first, second] = names;
const expected = {
  type: 'github', repository: 'ahling-works/agent-ui', file: 'npm-publish.yml',
  environment: 'npm-publish', permissions: ['createPackage'],
};

function fixture() {
  const state = new Map();
  const created = [];
  const io = {
    exists: () => true,
    read: name => state.get(name) ?? [],
    create: name => { created.push(name); state.set(name, expected); },
    pace: () => {},
  };
  return { state, created, io };
}

test('the default plan discovers existing packages without reading or changing private settings', async () => {
  const result = await configure([], { exists: name => name !== second, read: assert.fail, create: assert.fail });
  assert.deepEqual(result.packages, names.filter(name => name !== second));
  assert.deepEqual(result.unpublished, [second]);
  assert.deepEqual(trustArgs(first), [
    'trust', 'github', first, '--repo', 'ahling-works/agent-ui', '--file', 'npm-publish.yml',
    '--env', 'npm-publish', '--allow-publish', '--yes', '--registry', 'https://registry.npmjs.org/',
  ]);
});

test('resume checks the entire selection, creates only missing publishers and verifies them', async () => {
  const { state, created, io } = fixture();
  state.set(second, [expected]);
  const args = ['--', '--apply', '--packages=' + first + ',' + second];
  await configure(args, io);
  await configure(args, io);
  assert.deepEqual(created, [first]);
});

test('a conflicting publisher or permission blocks every write, including earlier packages', async () => {
  const { state, created, io } = fixture();
  for (const conflict of [{ environment: 'other' }, { type: 'gitlab' },
    { permissions: ['createStagedPackage'] }, { permissions: [] }, { permissions: ['createPackage', 'createPackage'] },
    { permissions: ['createPackage', 'createStagedPackage', 'manageDistTags'] }]) {
    state.set(names.at(-1), { ...expected, ...conflict });
    await assert.rejects(configure(['--apply'], io), /Unexpected publisher/);
  }
  assert.deepEqual(created, []);
});

test('the stage permission npm adds to every publisher is accepted', async () => {
  const { state, created, io } = fixture();
  const create = name => { io.create(name); state.set(name, { ...expected, permissions: ['createPackage', 'createStagedPackage'] }); };
  await configure(['--apply'], { ...io, create });
  await configure(['--apply'], { ...io, create });
  assert.deepEqual(created, names);
});

test('denied reads, missing requested packages and missing readback fail closed', async () => {
  const { io, created } = fixture();
  await assert.rejects(configure(['--apply'], { ...io, read: () => { throw Error('unauthorized'); } }), /unauthorized/);
  await assert.rejects(configure(['--apply', '--packages=' + first], { ...io, exists: () => false }), /First npm/);
  assert.deepEqual(created, []);
  await assert.rejects(configure(['--apply'], { ...io, read: () => [] }), /did not confirm/);
  assert.deepEqual(created, [first]);
});

test('malformed selection cannot broaden a trust grant', () => {
  assert.throws(() => selection(['--apply', '--packages=' + first, '--packages=' + second]), /only once/);
  for (const flag of ['--package=' + first, '--packages=', '--packages=unknown', '--packages=' + first + ',' + first]) {
    assert.throws(() => selection(['--apply', flag]));
  }
});
