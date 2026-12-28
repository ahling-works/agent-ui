import { beforeEach, describe, expect, it } from 'vitest';
import './permission-grant.js';
import { PermissionGrant } from './permission-grant.js';

async function mount(props: Partial<PermissionGrant> = {}): Promise<PermissionGrant> {
  const el = document.createElement('aui-permission-grant') as PermissionGrant;
  Object.assign(el, { state: 'ready', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('PermissionGrant', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('does not offer an unnamed grant', async () => {
    const el = await mount({ scope: '' });
    expect(el.shadowRoot?.querySelector('button')?.disabled).toBe(true);
  });

  it('reports a stable scope with the grant request', async () => {
    const el = await mount({ title: 'Repository access', scope: 'repo.read' });
    let detail: unknown;
    el.addEventListener('aui-permission-grant-requested', (event) => { detail = (event as CustomEvent).detail; });
    el.shadowRoot?.querySelector('button')?.click();
    expect(detail).toEqual({ title: 'Repository access', scope: 'repo.read' });
  });
});
