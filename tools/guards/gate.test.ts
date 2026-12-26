import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './source-scan.js';

const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));

describe('gate wiring', () => {
  it('exposes a single gate command', () => {
    expect(pkg.scripts.gate).toBe('pnpm typecheck && pnpm test');
  });

  it('has a root solution tsconfig so tsc -b resolves', () => {
    // Without this, `tsc -b` fails TS5083 and the gate can never pass.
    const root = JSON.parse(readFileSync(join(REPO_ROOT, 'tsconfig.json'), 'utf8'));
    const paths = (root.references as Array<{ path: string }>).map((r) => r.path).sort();
    expect(paths).toEqual([
      './packages/a2ui',
      './packages/ag-ui',
      './packages/core',
      './packages/mcp-apps',
      './packages/react',
      './packages/sdk',
      './packages/studio',
      './packages/tokens',
      './tools',
      './tsconfig.tooling.json',
    ]);
    expect(root.files).toEqual([]);
  });

  it('exposes the component generator', () => {
    expect(pkg.scripts['new:component']).toBeTruthy();
  });

  it('verifies packed consumers and keeps distribution private', () => {
    expect(pkg.scripts['verify:packages']).toContain('node ./scripts/verify-packages.mts');
    expect(Object.keys(pkg.scripts).some((key) => key.startsWith('release:publish'))).toBe(false);
  });

  it('keeps shared-runner Vitest timeouts explicitly bounded', () => {
    const config = readFileSync(join(REPO_ROOT, 'vitest.config.ts'), 'utf8');

    expect(config).toContain('testTimeout: 10_000');
    expect(config).toContain('hookTimeout: 20_000');
  });
});
