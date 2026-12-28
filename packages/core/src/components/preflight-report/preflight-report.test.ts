import { beforeEach, describe, expect, it } from 'vitest';
import './preflight-report.js';
import { PreflightReport } from './preflight-report.js';

async function mount(items: readonly unknown[]): Promise<PreflightReport> {
  const el = document.createElement('aui-preflight-report') as PreflightReport;
  Object.assign(el, { state: 'ready', items });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('PreflightReport', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders missing statuses as unknown rather than passing', async () => {
    const el = await mount(['Pending check', { label: 'No result' }]);
    const marks = [...(el.shadowRoot?.querySelectorAll('.status') ?? [])];
    expect(marks.map((mark) => mark.getAttribute('aria-label'))).toEqual(['Unknown', 'Unknown']);
    expect(marks.every((mark) => !mark.classList.contains('passed'))).toBe(true);
  });
});
