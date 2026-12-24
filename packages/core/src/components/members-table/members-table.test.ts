// @vitest-environment jsdom
/**
 * jsdom, not the repo-wide happy-dom, for the reason separator.test.ts gives:
 * happy-dom supports adoptedStyleSheets, so Lit never emits a <style> into the
 * shadow root and stylesheet assertions would read an empty string and pass
 * while checking nothing.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import axe from 'axe-core';
import { render } from 'lit';
import './members-table.js';
import { MembersTableEntry, MEMBER_STANDINGS, type MembersTable, type Member } from './members-table.js';

/** See progress.test.ts for why these two rules are disabled by name. */
const DISABLED_AXE_RULES = ['color-contrast', 'target-size'] as const;

const MEMBERS: Member[] = [
  { id: 'm1', name: 'Markus Ahling', email: 'markus@markus41.io', role: 'Owner', standing: 'active' },
  { id: 'm2', name: 'Priya Raman', email: 'priya@northwind.example', role: 'Can view', standing: 'invited' },
  { id: 'm3', name: 'Tom Okafor', role: 'Can view', standing: 'suspended' },
];

async function mount(props: Partial<MembersTable> = {}): Promise<MembersTable> {
  const el = document.createElement('aui-members-table') as MembersTable;
  Object.assign(el, { members: MEMBERS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const rows = (el: MembersTable) => [...(el.shadowRoot?.querySelectorAll('.row:not(.row-head)') ?? [])];

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('MembersTable composes the library', () => {
  it('renders one row per member, built from other catalog entries', async () => {
    // The point of the block. If these were hand-rolled spans, the block would
    // be a fourth implementation of an avatar rather than proof the library
    // composes.
    const el = await mount();
    expect(rows(el)).toHaveLength(MEMBERS.length);
    expect(el.shadowRoot?.querySelectorAll('aui-avatar')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.cell-standing aui-status-pill')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.cell-role aui-tag')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.compact-details aui-status-pill')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('.compact-details aui-tag')).toHaveLength(3);
  });

  it('does not reimplement initials — Avatar is given the name and derives them', async () => {
    // An earlier draft computed initials here. Two implementations of one rule
    // drift, and the library already owns this one.
    const avatar = (await mount()).shadowRoot?.querySelector('aui-avatar');
    expect(avatar?.getAttribute('name')).toBe('Markus Ahling');
    expect(avatar?.hasAttribute('initials')).toBe(false);
  });

  it('draws role as a Tag and standing as a StatusPill, never the other way round', async () => {
    // tag's own description says a state belongs in a StatusPill. Swapping
    // these is how a members list ends up shouting roles and whispering
    // suspensions.
    const el = await mount();
    const first = rows(el)[0]!;
    expect(first.querySelector('aui-tag')?.getAttribute('label')).toBe('Owner');
    expect(first.querySelector('aui-status-pill')?.getAttribute('label')).toBe('active');
  });

  it('maps every standing onto a palette tone, and invited is NOT a warning', async () => {
    const el = await mount();
    const tones = rows(el).map((r) => r.querySelector('aui-status-pill')?.getAttribute('tone'));
    expect(tones).toEqual(['success', 'info', 'danger']);
    // Pinned deliberately: an outstanding invitation is the normal middle of a
    // working flow, and colouring it amber teaches people to ignore amber.
    expect(tones).not.toContain('warning');
  });

  it('falls back to active when a member arrives with an unrecognised standing', async () => {
    const el = await mount({ members: [{ id: 'x', name: 'Nobody', standing: 'banished' as never }] });
    expect(rows(el)[0]!.querySelector('aui-status-pill')?.getAttribute('tone')).toBe('success');
  });

  it('covers every standing in MEMBER_STANDINGS — a new one must be mapped', async () => {
    // Non-vacuity for the tone map: adding a standing without a tone would
    // otherwise silently render as active.
    const el = await mount({
      members: MEMBER_STANDINGS.map((standing, i) => ({ id: `s${i}`, name: `P ${i}`, standing })),
    });
    const tones = rows(el).map((r) => r.querySelector('aui-status-pill')?.getAttribute('tone'));
    expect(new Set(tones).size).toBe(MEMBER_STANDINGS.length);
  });
});

describe('MembersTable reports, and decides nothing', () => {
  it('reports the member when the row menu is asked for, and opens no menu itself', async () => {
    // Who may remove whom is the host application's decision. A block that
    // opened its own menu would be a second, competing menu implementation in
    // a library that already ships one.
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-members-table-menu-requested', (e) =>
      seen.push((e as CustomEvent).detail),
    );
    (rows(el)[1]!.querySelector('.menu-button') as HTMLButtonElement).click();
    expect(seen).toEqual([{ id: 'm2', name: 'Priya Raman' }]);
    expect(el.shadowRoot?.querySelector('aui-menu')).toBeNull();
  });

  it('names each row control after its person, so they are not all called the same thing', async () => {
    const el = await mount();
    const labels = rows(el).map((r) => r.querySelector('.menu-button')?.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Manage Markus Ahling',
      'Manage Priya Raman',
      'Manage Tom Okafor',
    ]);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('uses native table semantics instead of promising an ARIA grid interaction model', async () => {
    const el = await mount();
    const table = el.shadowRoot?.querySelector('table');
    const headings = [...(el.shadowRoot?.querySelectorAll('th') ?? [])];

    expect(table?.getAttribute('aria-label')).toBe('People with access');
    expect(el.shadowRoot?.querySelector('[role="grid"]')).toBeNull();
    expect(headings).toHaveLength(4);
    expect(headings.every((heading) => heading.getAttribute('scope') === 'col')).toBe(true);
    expect(el.shadowRoot?.querySelectorAll('tbody tr')).toHaveLength(MEMBERS.length);
    expect(el.shadowRoot?.querySelectorAll('tbody td')).toHaveLength(MEMBERS.length * 4);
  });

  it('keeps host-owned row actions as named native buttons in document order', async () => {
    const el = await mount();
    const buttons = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.menu-button') ?? [])];

    expect(buttons.map((button) => button.type)).toEqual(['button', 'button', 'button']);
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, 0, 0]);
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Manage Markus Ahling',
      'Manage Priya Raman',
      'Manage Tom Okafor',
    ]);
  });
});

describe('MembersTable contract', () => {
  it('forwards its inferred event detail through the catalog renderer', () => {
    const seen: unknown[] = [];
    const container = document.createElement('div');
    render(
      MembersTableEntry.render({
        props: { members: MEMBERS, state: 'ready' },
        children: () => undefined,
        dispatch: (detail) => seen.push(detail),
      }),
      container,
    );
    container.querySelector('aui-members-table')?.dispatchEvent(
      new CustomEvent('aui-members-table-menu-requested', {
        detail: { id: 'm2', name: 'Priya Raman' },
      }),
    );
    expect(seen).toEqual([{ id: 'm2', name: 'Priya Raman' }]);
  });

  it('passes the focused table, ARIA-parentage, and button-name axe rules', async () => {
    const results = await axe.run(await mount(), {
      runOnly: {
        type: 'rule',
        values: [
          'aria-allowed-role',
          'aria-required-children',
          'aria-required-parent',
          'button-name',
          'scope-attr-valid',
          'td-has-header',
          'th-has-data-cells',
        ],
      },
    });

    expect(results.testEngine.version).toBeTruthy();
    expect(results.violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
  });

  it('is axe-clean holding real people', async () => {
    const results = await axe.run(await mount(), {
      rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('draws a header rule over three portrait rows while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // A round mark leads every ready row, so one leads every loading row too.
    expect(skeleton?.querySelectorAll('.sk-row > .sk-circle').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(4);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the people already listed while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(rows(el)).toHaveLength(MEMBERS.length);
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the list when offline and marks it stale — an empty table would read as "nobody has access"', async () => {
    const el = await mount({ state: 'offline' });
    expect(rows(el)).toHaveLength(MEMBERS.length);
    expect(el.shadowRoot?.textContent).toContain('Markus Ahling');
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('declares every state', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline', 'ready']) {
      expect(MembersTableEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(MembersTableEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });
});
