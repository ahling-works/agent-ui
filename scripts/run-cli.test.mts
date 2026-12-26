import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { resolveCliEntrypoint, spawnCliSync } from './run-cli.mts';

for (const manager of ['npm', 'pnpm'] as const) {
  test(`${manager} runs through the cross-platform package CLI boundary`, () => {
    const result = spawnCliSync(manager, ['--version'], { encoding: 'utf8' });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(result.stdout.trim(), /^\d+\.\d+\.\d+$/);

    const entrypoint = resolveCliEntrypoint(manager);
    assert.ok(entrypoint, `${manager} JavaScript entrypoint was not resolved`);
    assert.ok(!entrypoint.toLowerCase().endsWith('.cmd'));
  });
}

test('the pinned pnpm version is the one the runner executes', () => {
  const result = spawnCliSync('pnpm', ['--version'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  // Two fields name pnpm. When they differ, which one runs depends on who starts it.
  const { packageManager, devDependencies } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(packageManager, `pnpm@${devDependencies.pnpm}`);
  assert.equal(result.stdout.trim(), devDependencies.pnpm);
});

test('the pinned npm version is the one used to pack and publish', () => {
  const result = spawnCliSync('npm', ['--version'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.stdout.trim(), '11.16.0');
});

test('npm runs under the exact current Node instead of its shim Node', () => {
  const result = spawnCliSync('npm', ['version', '--json'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(JSON.parse(result.stdout).node, process.versions.node);
});
