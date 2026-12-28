import { beforeEach, describe, expect, it } from 'vitest';
import './sparkline.js';
import { Sparkline } from './sparkline.js';

async function mount(values: readonly number[]): Promise<Sparkline> {
  const el = document.createElement('aui-sparkline') as Sparkline;
  Object.assign(el, { state: 'ready', values });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('Sparkline', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('uses the data range for high-valued series', async () => {
    const path = elPath(await mount([990, 995, 1000]));
    expect(path).not.toBe('M 0 30 L 50 29.87 L 100 29.74');
    const yValues = [...path.matchAll(/(?:M|L) \S+ (\S+)/g)].map((match) => match[1]);
    expect(new Set(yValues).size).toBeGreaterThan(1);
  });
});

function elPath(el: Sparkline): string { return el.shadowRoot?.querySelector('path')?.getAttribute('d') ?? ''; }
