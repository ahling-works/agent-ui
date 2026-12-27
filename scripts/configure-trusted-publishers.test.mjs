import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assertTrustedPublishingEnvironment,
  buildPlan,
  packageNames,
  TRUSTED_PUBLISHER,
  trustArgs,
} from './configure-trusted-publishers.mjs';

test('the trust plan covers every publishable package with the protected workflow', () => {
  const plan = buildPlan();
  assert.equal(plan.length, 7);
  assert.deepEqual(plan.map(({ package: name }) => name), packageNames());
  assert.ok(!packageNames().includes('@ahling_dev/agent-ui-react'));
  for (const row of plan) {
    assert.deepEqual(row.command, ['npm', ...trustArgs(row.package)]);
    assert.deepEqual(row.command.slice(0, 3), ['npm', 'trust', TRUSTED_PUBLISHER.provider]);
    assert.ok(row.command.includes('--allow-publish'));
    assert.ok(row.command.includes('--yes'));
  }
});

test('the trust relationship is pinned to the release workflow environment', () => {
  assert.deepEqual(TRUSTED_PUBLISHER, {
    provider: 'github',
    repository: 'ahling-works/agent-ui',
    file: 'npm-publish.yml',
    environment: 'npm-publish',
    permission: '--allow-publish',
  });
});

test('publishing refuses local credentials and requires GitHub OIDC', () => {
  assert.throws(() => assertTrustedPublishingEnvironment({}), /GitHub Actions OIDC/);
  assert.throws(
    () => assertTrustedPublishingEnvironment({ GITHUB_ACTIONS: 'true' }),
    /ACTIONS_ID_TOKEN_REQUEST_URL and ACTIONS_ID_TOKEN_REQUEST_TOKEN/,
  );
  assert.doesNotThrow(() => assertTrustedPublishingEnvironment({
    GITHUB_ACTIONS: 'true',
    ACTIONS_ID_TOKEN_REQUEST_URL: 'https://actions.example.test/oidc',
    ACTIONS_ID_TOKEN_REQUEST_TOKEN: 'fixture',
  }));
});
