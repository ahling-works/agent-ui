import { describe, it, expect, beforeEach } from 'vitest';
import './button.js';
import { Button as ButtonClass, ButtonEntry, type Button } from './button.js';
import styles from './button.css?inline';

async function mount(props: Partial<Button> = {}, parent: ParentNode = document.body): Promise<Button> {
  const el = document.createElement('aui-button') as Button;
  Object.assign(el, { label: 'Save', ...props });
  parent.append(el);
  await el.updateComplete;
  return el;
}

function control(el: Button): HTMLButtonElement | null {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.root') ?? null;
}

function stateBlock(el: Button): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>('.state') ?? null;
}

describe('Button element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is a native button, so Space and Enter both activate it without a key handler', async () => {
    const el = await mount();
    expect(control(el)?.tagName).toBe('BUTTON');
    expect(control(el)?.getAttribute('type')).toBe('button');
  });

  it('delegates host focus to its native button unless disabled', async () => {
    const el = await mount();

    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(control(el));

    el.disabled = true;
    await el.updateComplete;
    const elsewhere = document.createElement('button');
    document.body.append(elsewhere);
    elsewhere.focus();
    el.focus();
    expect(document.activeElement).toBe(elsewhere);
  });

  it('submits the nearest form only when explicitly configured as a submit button', async () => {
    const form = document.createElement('form');
    document.body.append(form);
    const el = await mount({}, form);
    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
    });

    control(el)?.click();
    await Promise.resolve();
    expect(submissions).toBe(0);

    el.type = 'submit';
    await el.updateComplete;
    expect(control(el)?.type).toBe('submit');
    control(el)?.click();
    await Promise.resolve();
    expect(submissions).toBe(1);

    el.addEventListener('click', (event) => event.preventDefault(), { once: true });
    control(el)?.click();
    await Promise.resolve();
    expect(submissions).toBe(1);
  });

  it('normalizes an unsupported native type to the inert button default', async () => {
    const el = await mount({ type: 'reset' as Button['type'] });
    expect(el.type).toBe('button');
    expect(el.getAttribute('type')).toBe('button');
    expect(control(el)?.type).toBe('button');
  });

  it('takes its accessible name from the label', async () => {
    const el = await mount({ label: 'Open the report' });
    expect(control(el)?.textContent?.trim()).toBe('Open the report');
    expect(control(el)?.getAttribute('aria-label')).toBe('Open the report');
  });

  /* The accessible-name contract, on its own rather than as one assertion
     inside a test that sets eight properties and would fail for seven other
     reasons. Issue #277: a consumer measured 72 `<AuiButton>` usages with
     zero `aria-label`, because the five buttons needing a name DIFFERENT from
     their visible text stayed plain `<button>`.

     The property path was already covered. The ATTRIBUTE path was not, and
     that is the one that shipped a defect: the docs site wrote
     `accessible-label` for a release. Lit maps a property to an ALL-LOWERCASE
     attribute -- it does not kebab-case -- so the element observed nothing, the
     property stayed empty, and the accessible name silently fell back to the
     visible label. Every suite was green throughout, because nothing asserted
     an attribute reaching the property. */
  describe('accessible name', () => {
    it('is settable independently of the visible label, and lands on the node carrying the role', async () => {
      const el = await mount({ label: 'Open report', accessibleLabel: 'Open the quarterly report' });
      const button = control(el)!;

      // Visible label and accessible name DIFFER -- the whole point.
      expect(button.textContent?.trim()).toBe('Open report');
      expect(button.getAttribute('aria-label')).toBe('Open the quarterly report');

      /* On the inner <button>, not the host. Accessible-name computation
         applies to the element carrying the role, and the host has none, so a
         name parked there would name a node no assistive technology is
         reading. Asserted as an absence because that is the failure mode. */
      expect(el.hasAttribute('aria-label')).toBe(false);
      expect(button.tagName).toBe('BUTTON');
    });

    it('is reachable from HTML through the attribute the element actually observes', async () => {
      const observed = (ButtonClass as unknown as { observedAttributes: string[] }).observedAttributes;
      expect(observed).toContain('accessiblelabel');

      const el = document.createElement('aui-button') as Button;
      el.setAttribute('label', 'Save');
      el.setAttribute('accessiblelabel', 'Save the draft');
      document.body.append(el);
      await el.updateComplete;

      expect(el.accessibleLabel).toBe('Save the draft');
      expect(control(el)?.getAttribute('aria-label')).toBe('Save the draft');
    });

    it('is NOT reachable through a kebab-cased spelling, which is why one shipped inert', async () => {
      const el = document.createElement('aui-button') as Button;
      el.setAttribute('label', 'Search');
      el.setAttribute('accessible-label', 'Search this site');
      document.body.append(el);
      await el.updateComplete;

      /* Pinning the trap, not endorsing it. Today the kebab spelling reaches
         nothing and the name falls back to the visible label -- silently, which
         is what made it survive a release. If a kebab alias is ever added, this
         test fails and the change becomes deliberate rather than incidental. */
      expect(el.accessibleLabel).toBe('');
      expect(control(el)?.getAttribute('aria-label')).toBe('Search');
    });

    it('falls back to the visible label when the accessible name is empty or blank', async () => {
      expect(control(await mount({ label: 'Save' }))?.getAttribute('aria-label')).toBe('Save');
      expect(
        control(await mount({ label: 'Save', accessibleLabel: '   ' }))?.getAttribute('aria-label'),
      ).toBe('Save');
    });
  });

  it('keeps rich action content decorative while forwarding controlled button semantics', async () => {
    const el = await mount({
      label: 'Open report',
      accessibleLabel: 'Open the quarterly report',
      iconSvg: '<svg viewBox="0 0 24 24" stroke="currentColor"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
      iconPlacement: 'end',
      pressed: false,
      expanded: true,
      controls: 'report-panel report-details',
      opensInBrowser: true,
    });
    const button = control(el)!;
    expect(button.getAttribute('aria-label')).toBe('Open the quarterly report');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe('report-panel report-details');
    expect(button.getAttribute('aria-describedby')).toBe('button-browser-disclosure');
    expect(button.querySelector('.visually-hidden')?.textContent).toBe('Opens in your browser');
    expect(button.querySelectorAll('button, a, input, select, textarea')).toHaveLength(0);
  });

  it('keeps the visible label when icon-only mode has no icon', async () => {
    const el = await mount({
      label: 'Back',
      accessibleLabel: 'Back to drafts',
      iconOnly: true,
    });
    const button = control(el)!;
    const label = button.querySelector<HTMLElement>('[part="label"]');
    expect(button.getAttribute('aria-label')).toBe('Back to drafts');
    expect(button.querySelector('svg')).toBeNull();
    expect(label?.hidden).toBe(false);
    expect(label?.textContent).toBe('Back');
  });

  it('drops executable rich markup and leaves the labelled native action intact', async () => {
    const el = await mount({
      label: 'Continue',
      iconSvg: '<svg viewBox="0 0 24 24" onload="window.executed=true"><script>window.executed=true</script><image href="https://example.invalid/pixel"/></svg>',
    });
    expect(control(el)?.querySelector('svg')).toBeNull();
    expect(control(el)?.getAttribute('aria-label')).toBe('Continue');
    expect((window as unknown as { executed?: boolean }).executed).toBeUndefined();
  });

  it('omits toggle and disclosure semantics unless the host explicitly supplies them', async () => {
    const el = await mount();
    expect(control(el)?.hasAttribute('aria-pressed')).toBe(false);
    expect(control(el)?.hasAttribute('aria-expanded')).toBe(false);
    expect(control(el)?.hasAttribute('aria-controls')).toBe(false);
    expect(control(el)?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('reports a press, naming the control that was pressed', async () => {
    const el = await mount({ label: 'Save' });
    const detail: unknown[] = [];
    el.addEventListener('aui-button-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    control(el)?.click();
    await el.updateComplete;
    expect(detail).toEqual([{ label: 'Save' }]);
  });

  it('keeps its label and its focusability while busy, and reports aria-busy', async () => {
    // The failure this pins: replacing the label with a spinner deletes the
    // accessible name, and disabling the control moves focus mid-wait — both
    // take away the only explanation of why nothing is happening.
    const el = await mount({ label: 'Save', busy: true });
    expect(control(el)?.textContent?.trim()).toBe('Save');
    expect(control(el)?.getAttribute('aria-busy')).toBe('true');
    expect(control(el)?.hasAttribute('disabled')).toBe(false);
  });

  it('drops a second press while busy rather than starting the action twice', async () => {
    const el = await mount({ busy: true });
    const detail: unknown[] = [];
    el.addEventListener('aui-button-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    control(el)?.click();
    await el.updateComplete;
    expect(detail).toEqual([]);
  });

  it('omits aria-busy entirely when the action is not running', async () => {
    const el = await mount();
    expect(control(el)?.hasAttribute('aria-busy')).toBe(false);
  });

  it('disables the native control, which is what takes it out of the tab order', async () => {
    const el = await mount({ disabled: true });
    expect(control(el)?.hasAttribute('disabled')).toBe(true);
  });

  it('reflects variant and size so the recipe rules in its own stylesheet match', async () => {
    // `:host([variant='solid'])` and `:host([size='sm'])` are the whole recipe
    // layer. If the attribute stops being reflected, every variant and size
    // silently collapses to the unstyled base rule and nothing throws.
    const el = await mount({ variant: 'outline', size: 'lg' });
    expect(el.getAttribute('variant')).toBe('outline');
    expect(el.getAttribute('size')).toBe('lg');
  });

  it('reflects the declared defaults too, so an unconfigured button is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('variant')).toBe('solid');
    expect(el.getAttribute('size')).toBe('md');
  });

  it('sets data-palette from tone, which is what re-points the eight palette roles', async () => {
    const el = await mount({ tone: 'danger' });
    expect(el.getAttribute('data-palette')).toBe('danger');
    el.tone = 'success';
    await el.updateComplete;
    expect(el.getAttribute('data-palette')).toBe('success');
  });

  it('resolves an unlabelled control to the error state rather than a blank coloured box', async () => {
    const el = await mount({ label: '   ' });
    expect(control(el)).toBeNull();
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(stateBlock(el)?.hasAttribute('role')).toBe(false);
    expect(el.shadowRoot?.querySelector('.surface-live-alert')?.getAttribute('role')).toBe(
      'alert',
    );
    expect(el.shadowRoot?.querySelector('.surface-live-region')?.textContent).toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'pressed' as Button['state'] });
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the control when not ready', async () => {
    for (const state of ['empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      expect(control(el), `${state} kept the control`).toBeNull();
      expect(stateBlock(el)?.textContent?.trim()).not.toBe('');
    }
  });

  it('keeps the control as an unreachable spacer while loading, so the box is the control\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real button stays in flow so the surface does not grow
    // 54px the moment it starts loading, and is hidden from readers and from
    // the tab order because it is last render's control, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = control(el)?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(stateBlock(el)?.getAttribute('data-kind')).toBe('loading');
    expect(stateBlock(el)?.querySelector('.sk-block')).not.toBeNull();
  });

  it('keeps the control on screen while streaming, busy, and drops a press', async () => {
    const el = await mount({ state: 'streaming' });
    const button = control(el)!;
    expect(button.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.disabled).toBe(false);
    let presses = 0;
    el.addEventListener('aui-button-activated', () => (presses += 1));
    button.click();
    expect(presses).toBe(0);
    expect(stateBlock(el)?.querySelector('.state-dots')).not.toBeNull();
  });
});

describe('Button stylesheet', () => {
  it('removes both control transitions and the busy animation under reduced motion', () => {
    expect(String(ButtonClass.styles)).toContain(styles);
    const reduced = styles.slice(styles.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toMatch(/\.root\s*\{[^}]*transition:\s*none/);
    expect(reduced).toMatch(/:host\(\[busy\]\) \.root::before\s*\{[^}]*animation:\s*none/);
  });
});

describe('Button entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ButtonEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ButtonEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('adds submit behavior without changing existing button payloads', () => {
    expect(ButtonEntry.props.parse({ label: 'Save', state: 'ready' })).toEqual({
      label: 'Save',
      state: 'ready',
    });
    expect(ButtonEntry.props.parse({ label: 'Save', type: 'submit', state: 'ready' }))
      .toMatchObject({ type: 'submit' });
    expect(ButtonEntry.props.safeParse({ label: 'Save', type: 'reset', state: 'ready' }).success)
      .toBe(false);
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...ButtonEntry.parts].sort()).toEqual(['icon', 'label', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('bounds model-authored semantics and keeps raw SVG out of the declarative schema', () => {
    expect(ButtonEntry.props.safeParse({ label: 'Open', controls: 'menu-panel', pressed: false, expanded: true, opensInBrowser: true, state: 'ready' }).success).toBe(true);
    expect(ButtonEntry.props.safeParse({ label: 'Open', controls: 'bad id!', state: 'ready' }).success).toBe(false);
    expect(ButtonEntry.props.safeParse({ label: 'Open', iconSvg: '<svg onload="alert(1)"></svg>', state: 'ready' }).success).toBe(true);
    expect('iconSvg' in ButtonEntry.props.shape).toBe(false);
  });

  it('projects no children — a button is its own content', () => {
    expect(ButtonEntry.acceptsChildren).toBe(false);
  });

  it('ships no approval vocabulary in its default or example copy', () => {
    // consent-boundary.test.ts pins the allowlist to ToolCallCard alone: a
    // control a person must agree to belongs in ActionCard, projected from the
    // host's own light DOM (this repo's issue #18). A CALLER may pass such a
    // label; shipping one as the preview would put this component on the wrong
    // side of that boundary by default.
    const words = ['approve', 'decline', 'deny', 'reject', 'confirm', 'allow', 'consent'];
    const shipped = [
      ButtonEntry.description,
      String(ButtonEntry.preview?.props.label ?? ''),
      ...Object.values(ButtonEntry.states).map((copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`),
    ]
      .join(' ')
      .toLowerCase();
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Button designed-state shape', () => {
  it('draws one button-shaped block while loading, not three lines of prose', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-line, .sk-circle').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and offers no control that would go nowhere', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(control(el)).toBeNull();
  });
});
