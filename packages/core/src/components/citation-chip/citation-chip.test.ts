import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import './citation-chip.js';
import { CitationChip, CitationChipEntry, boundExcerpt, type CitationSource } from './citation-chip.js';

const RICH_SOURCE: CitationSource = {
  title: 'Q3 board pack.docx',
  kind: 'stored',
  url: 'https://example.invalid/q3',
  evidence: {
    supportLabel: 'Directly quoted',
    excerpt: 'Revenue grew twelve percent quarter over quarter, driven by the enterprise segment.',
  },
  descriptor: {
    provider: 'SharePoint',
    itemType: 'Document',
    workspaceLocation: '/Finance/Q3/board-pack.docx',
    modifiedAt: '2026-08-25T15:04:00Z',
    modifiedBy: 'Priya Shah',
    owner: 'Finance',
    sizeBytes: 245_760,
  },
};

async function mount(props: Partial<CitationChip> = {}): Promise<CitationChip> {
  const el = document.createElement('aui-citation-chip') as CitationChip;
  Object.assign(el, { ordinal: 1, source: RICH_SOURCE, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function query(el: CitationChip, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function emittedParts(el: CitationChip): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

async function pointer(el: CitationChip, type: 'mouseenter' | 'mouseleave'): Promise<void> {
  query(el, '.root')?.dispatchEvent(new MouseEvent(type));
  await el.updateComplete;
}

async function press(el: CitationChip, key: string): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  query(el, '.root')?.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

async function focusMarker(el: CitationChip): Promise<HTMLElement> {
  const marker = query(el, '[part="marker"]');
  if (!marker) throw new Error('Citation marker was not rendered');
  marker.focus();
  await el.updateComplete;
  return marker;
}

describe('CitationChip element', () => {
  // vi.spyOn hands back an existing spy with its old calls, so each test puts the original back.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    document.body.innerHTML = '';
  });

  // ---------------------------------------------------------------------------
  // The two mandated scenarios: a claim with nothing behind it, and a
  // paragraph carrying eight or more markers — the shapes 60 days of
  // production telemetry says are the load-bearing ones (87 of 163 sourced
  // answers pulled eight-plus sources; the honest remaining question is
  // whether a SINGLE inline marker survives being one of that many).
  // ---------------------------------------------------------------------------

  describe('nothing-was-read case', () => {
    it('still renders a marker when the reply named no source, and explains why', async () => {
      const el = await mount({ source: null });
      expect(query(el, 'button.marker')).toBeNull();
      const note = query(el, '.marker--unavailable');
      expect(note?.getAttribute('role')).toBe('note');
      expect(note?.getAttribute('tabindex')).toBe('0');
      expect(note?.textContent?.trim()).toBe('1');
    });

    it('preserves the read-receipt semantic: nothing was read, so nothing to check it against', async () => {
      const el = await mount({ source: null });
      const reason = query(el, '.panel-reason')?.textContent ?? '';
      expect(reason).toContain("didn't name a source");
      expect(reason).toContain('nothing to check it against');
    });

    it('is a note, not a control — nothing pressable when there is nothing to open', async () => {
      const el = await mount({ source: null });
      expect(el.shadowRoot?.querySelectorAll('button')).toHaveLength(0);
    });

    it('gives a DIFFERENT reason when a source is named but carries no safe address', async () => {
      const el = await mount({ source: { title: 'Untitled', kind: 'cited' } });
      const reason = query(el, '.panel-reason')?.textContent ?? '';
      expect(reason).toBe('This source has no address this app can open.');
      expect(reason).not.toContain('nothing to check it against');
    });

    it('re-validates the url at runtime, independent of the A2UI schema refine', async () => {
      // The zod refine only guards the declarative prop path; an imperative
      // caller can set `.source` directly with anything. `openable` must not
      // trust an unsafe url just because it is present.
      const el = await mount({ source: { title: 'x', kind: 'cited', url: 'javascript:alert(1)' } });
      expect(query(el, 'button.marker')).toBeNull();
      expect(query(el, '.panel-reason')?.textContent).toBe('This source has no address this app can open.');
    });
  });

  describe('eight-plus markers inline (the load-bearing overflow shape)', () => {
    it('mounts eight independent markers in one paragraph with no cross-talk between panels', async () => {
      const paragraph = document.createElement('p');
      document.body.append(paragraph);
      const chips: CitationChip[] = [];
      for (let ordinal = 1; ordinal <= 8; ordinal += 1) {
        const chip = document.createElement('aui-citation-chip') as CitationChip;
        Object.assign(chip, { ordinal, source: { ...RICH_SOURCE, title: `Source ${ordinal}` } });
        paragraph.append(chip);
        chips.push(chip);
      }
      await Promise.all(chips.map((chip) => chip.updateComplete));

      expect(chips).toHaveLength(8);
      expect(chips.map((chip) => query(chip, '.marker')?.textContent?.trim())).toEqual(
        ['1', '2', '3', '4', '5', '6', '7', '8'],
      );

      // Fixed id (`citation-panel`), not a generated one — the Blazor original
      // needed `Guid.NewGuid()` per instance because its markers share one
      // light-DOM document; each of these eight has its own shadow root, so
      // the same id resolves correctly, and only correctly, inside each one.
      for (const chip of chips) {
        expect(query(chip, '#citation-panel')).toBe(query(chip, '.panel'));
      }

      // Independence proven mechanically, not by reading a pseudo-class
      // happy-dom never evaluates (`:hover` — see aui-tooltip's own test
      // file for that caveat): only ONE Escape listener exists across all
      // eight chips after hovering the third, and dismissing it marks ONLY
      // that chip's root — the other seven are untouched.
      const add = vi.spyOn(document, 'addEventListener');
      await pointer(chips[2]!, 'mouseenter');
      expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

      const escape = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      document.body.dispatchEvent(escape);
      await Promise.all(chips.map((chip) => chip.updateComplete));
      for (const [index, chip] of chips.entries()) {
        expect(query(chip, '.root')?.hasAttribute('data-suppressed'), `marker ${index + 1}`).toBe(
          index === 2,
        );
      }
    });

    it('does not collapse into a "+N more" control — that is source-chips\' job, not this one\'s', async () => {
      // A single inline marker has no overflow of its own to collapse; the
      // per-answer overflow row already exists in aui-source-chips
      // (source-chips.ts, `renderOverflow`/`max`/`hiddenCount`). Fabricating
      // an analogous control here would duplicate, not extend, that surface.
      const el = await mount();
      expect(query(el, '.overflow')).toBeNull();
      expect('max' in el).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // The marker and its panel.
  // ---------------------------------------------------------------------------

  it('numbers the marker with its ordinal', async () => {
    const el = await mount({ ordinal: 3 });
    expect(query(el, '.marker')?.textContent?.trim()).toBe('3');
  });

  it('renders an openable marker as a real button when the source has a safe url', async () => {
    const el = await mount();
    const button = query(el, 'button.marker');
    expect(button).not.toBeNull();
    expect(button?.getAttribute('aria-label')).toBe('Open source: Q3 board pack.docx');
  });

  it('names the panel with an IDREF that resolves inside this shadow root', async () => {
    const el = await mount();
    const describedBy = query(el, '.marker')?.getAttribute('aria-describedby');
    expect(describedBy).toBe('citation-panel');
    expect(query(el, `#${describedBy}`)).toBe(query(el, '.panel'));
  });

  it('shows the source title, kind copy, support label, claim and excerpt', async () => {
    const el = await mount({ claim: 'Revenue grew 12% this quarter.' });
    expect(query(el, '.panel-title')?.textContent).toBe('Q3 board pack.docx');
    expect(query(el, '.panel-kind')?.textContent).toBe('Stored in your workspace');
    expect(query(el, '.panel-support')?.textContent).toBe('Directly quoted');
    expect(query(el, '.panel-claim')?.textContent).toContain('Revenue grew 12% this quarter.');
    expect(query(el, '.panel-excerpt')?.textContent).toContain('Revenue grew twelve percent');
  });

  it('maps every source kind to the person-facing sentence, never a raw enum value', async () => {
    const cases: Array<[CitationSource['kind'], string]> = [
      ['attachment', 'You attached this'],
      ['stored', 'Stored in your workspace'],
      ['generated', 'Created by this app'],
      ['cited', 'Cited source'],
    ];
    for (const [kind, copy] of cases) {
      const el = await mount({ source: { ...RICH_SOURCE, kind } });
      expect(query(el, '.panel-kind')?.textContent, kind).toBe(copy);
    }
  });

  it('shows provenance and metadata lines only when the descriptor carries them', async () => {
    const el = await mount();
    expect(query(el, '.panel-provenance')?.textContent).toBe('SharePoint · Document');
    const metadata = [...(el.shadowRoot?.querySelectorAll('.panel-metadata') ?? [])].map((n) =>
      n.textContent?.trim(),
    );
    expect(metadata.some((line) => line?.startsWith('Location in workspace:'))).toBe(true);
    expect(metadata.some((line) => line?.startsWith('Last updated:'))).toBe(true);
    expect(metadata.some((line) => line === 'Last modified by: Priya Shah')).toBe(true);
    expect(metadata.some((line) => line === 'Owner: Finance')).toBe(true);
    expect(metadata.some((line) => line === 'Size: 245,760 bytes')).toBe(true);
  });

  it('formats the last-updated line on the local clock and prints no offset label', async () => {
    // ChatCitationChip.razor:344-356 — the founder-reported bug was a value
    // already converted to local time and then labelled UTC. The fix here is
    // to print neither "UTC" nor any numeric offset at all.
    const el = await mount();
    const line = [...(el.shadowRoot?.querySelectorAll('.panel-metadata') ?? [])]
      .map((n) => n.textContent ?? '')
      .find((text) => text.startsWith('Last updated:'));
    expect(line).toBeDefined();
    expect(line).not.toMatch(/UTC/);
    expect(line).not.toMatch(/[+-]\d{2}:\d{2}/);
  });

  it('says provenance is unrecorded only when every metadata field is absent', async () => {
    const withMeta = await mount();
    expect(query(withMeta, '.panel-provenance-unknown' as string)).toBeNull();
    const bare = await mount({ source: { title: 'Untitled', kind: 'cited' } });
    const notes = [...(bare.shadowRoot?.querySelectorAll('.panel-note') ?? [])].map((n) => n.textContent);
    expect(notes).toContain("Where this came from wasn't recorded.");
  });

  it('marks a shortened claim or excerpt, never silently truncating without saying so', async () => {
    const long = 'word '.repeat(80).trim();
    const el = await mount({
      claim: long,
      source: { ...RICH_SOURCE, evidence: { excerpt: long } },
    });
    const notes = [...(el.shadowRoot?.querySelectorAll('.panel-note') ?? [])].map((n) => n.textContent);
    expect(notes.filter((note) => note === 'Shortened to fit')).toHaveLength(2);
  });

  // ---------------------------------------------------------------------------
  // The three-way excerpt-absence copy, ported from
  // ChatCitationChip.ExcerptUnknownCopy — kept apart because collapsing any
  // two would state grounding the binding does not carry.
  // ---------------------------------------------------------------------------

  describe('excerpt-absence copy (three shapes, never collapsed)', () => {
    it('says a cited source was not quoted', async () => {
      const el = await mount({ source: { title: 'Report', kind: 'cited', url: 'https://example.invalid/r' } });
      const note = query(el, '.panel-note')?.textContent ?? '';
      expect(note).toContain('cited, not quoted');
      expect(note).toContain('Open the file to read it.');
    });

    it('says there is no evidence record at all, when the source carries none', async () => {
      const el = await mount({ source: { title: 'Report', kind: 'stored', url: 'https://example.invalid/r' } });
      const note = query(el, '.panel-note')?.textContent ?? '';
      expect(note).toContain('no record of which part');
    });

    it('says the file was used but no wording was kept, when evidence exists without an excerpt', async () => {
      const el = await mount({
        source: {
          title: 'Report',
          kind: 'stored',
          url: 'https://example.invalid/r',
          evidence: { supportLabel: 'Paraphrased' },
        },
      });
      const note = query(el, '.panel-note')?.textContent ?? '';
      expect(note).toContain('no wording from it was kept');
    });

    it('does not invite opening the file when there is no address to open', async () => {
      const el = await mount({ source: { title: 'Report', kind: 'cited' } });
      const note = query(el, '.panel-note')?.textContent ?? '';
      expect(note).toContain('cited, not quoted');
      expect(note).not.toContain('Open the file');
    });

    it('shows the claim instead, and skips the excerpt-absence copy, when a claim was retained', async () => {
      // Provenance is given here so `hasSourceMetadata` is true — isolating
      // this assertion to the excerpt/claim note, not the SEPARATE
      // "wasn't recorded" note that fires when there is no metadata at all.
      const el = await mount({
        claim: 'The number came from here.',
        source: {
          title: 'Report',
          kind: 'stored',
          url: 'https://example.invalid/r',
          descriptor: { provider: 'SharePoint' },
        },
      });
      expect(query(el, '.panel-claim')).not.toBeNull();
      expect(query(el, '.panel-note')).toBeNull();
    });
  });

  it('never navigates itself — clicking reports and dismisses, it does not follow the url', async () => {
    const el = await mount();
    const activated = vi.fn();
    el.addEventListener('aui-citation-activated', activated as EventListener);
    query(el, 'button.marker')?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(activated).toHaveBeenCalledTimes(1);
    const detail = (activated.mock.calls[0]?.[0] as CustomEvent).detail;
    expect(detail).toEqual({ ordinal: 1, url: RICH_SOURCE.url });
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);
  });

  // ---------------------------------------------------------------------------
  // Hover AND focus, Escape dismissal, restoring focus — ported behavior from
  // aui-tooltip's already-proven pattern, simplified because this panel
  // (unlike the Blazor original's conditionally-mounted one) never leaves the
  // DOM, so aria-describedby never dangles and Tab needs no manual transfer.
  // ---------------------------------------------------------------------------

  it('shows on hover AND on focus, through one CSS rule', async () => {
    const css = readFileSync(join(import.meta.dirname, 'citation-chip.css'), 'utf8');
    expect(css).toMatch(/\.root:hover \.panel/);
    expect(css).toMatch(/\.root:focus-within \.panel/);
    expect(css.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/(^|[^-\w:]):focus(?![-\w(])/);
  });

  it('dismisses a focus-opened panel on Escape and returns focus to the marker', async () => {
    const el = await mount();
    const marker = await focusMarker(el);
    await press(el, 'Escape');
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(true);
    expect(el.shadowRoot?.activeElement).toBe(marker);

    marker.blur();
    await el.updateComplete;
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
  });

  it('treats moving focus from the marker into the panel as one continuous visit', async () => {
    const el = await mount();
    const marker = await focusMarker(el);
    const panel = query(el, '.panel');
    if (!panel) throw new Error('panel missing');
    marker.dispatchEvent(new FocusEvent('focusout', { relatedTarget: panel, bubbles: false }));
    panel.dispatchEvent(new FocusEvent('focusin', { relatedTarget: marker, bubbles: false }));
    await el.updateComplete;
    // Suppression was never armed, and nothing dismissed the panel simply
    // because focus moved to a sibling still inside this component.
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
  });

  it('adds and removes one Escape listener idempotently, only while the panel is visible', async () => {
    const el = await mount();
    const add = vi.spyOn(el.ownerDocument, 'addEventListener');
    const remove = vi.spyOn(el.ownerDocument, 'removeEventListener');

    await pointer(el, 'mouseenter');
    await pointer(el, 'mouseenter');
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

    await press(el, 'Escape');
    await pointer(el, 'mouseleave');
    expect(remove.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
  });

  it('swallows Escape only while there is something to hide', async () => {
    const el = await mount();
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));
    await pointer(el, 'mouseenter');
    await press(el, 'Escape');
    expect(outer).toEqual([]);
    await press(el, 'Escape');
    expect(outer).toEqual(['reached the host']);
  });

  // ---------------------------------------------------------------------------
  // Reserved size, for the arrival states.
  // ---------------------------------------------------------------------------

  it('keeps the marker under an inert placeholder while loading', async () => {
    const el = await mount({ state: 'loading' });
    const spacer = el.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(el.shadowRoot?.querySelector('.sk-circle')).not.toBeNull();
  });

  it('keeps the marker live and readable while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(query(el, '.marker')?.textContent?.trim()).toBe('1');
  });

  it('resets any live hover/focus interaction once the state leaves ready or streaming', async () => {
    // happy-dom never evaluates `:hover`, so independence is proven the same
    // mechanical way as the eight-marker case: by the Escape listener's
    // lifecycle, which only exists while this component believes its panel
    // is visible.
    const el = await mount();
    const add = vi.spyOn(el.ownerDocument, 'addEventListener');
    const remove = vi.spyOn(el.ownerDocument, 'removeEventListener');

    await pointer(el, 'mouseenter');
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

    el.state = 'error';
    await el.updateComplete;
    // Leaving ready/streaming must drop the listener even though the pointer
    // never left — a stale "still hovering" flag surviving the state change
    // would otherwise re-arm Escape handling for a panel that is not shown.
    expect(remove.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);

    el.state = 'ready';
    await el.updateComplete;
    expect(query(el, '.root')?.hasAttribute('data-suppressed')).toBe(false);
    // No listener re-appears just from returning to ready: the pointer
    // bookkeeping was cleared, not merely paused.
    expect(add.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(1);
  });

  // ---------------------------------------------------------------------------
  // Data-quality downgrade: a marker with no ordinal is not numbered content.
  // ---------------------------------------------------------------------------

  it('resolves a non-positive or fractional ordinal to error rather than an unnumbered marker', async () => {
    for (const ordinal of [0, -1, 1.5]) {
      const el = await mount({ ordinal });
      expect(query(el, '.marker'), String(ordinal)).toBeNull();
      expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    }
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as CitationChip['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('boundExcerpt', () => {
  it('returns null for absent or blank excerpts', () => {
    expect(boundExcerpt(undefined)).toBeNull();
    expect(boundExcerpt('   ')).toBeNull();
  });

  it('normalises internal whitespace without cutting a short excerpt', () => {
    expect(boundExcerpt('one  \n\n  two   three')).toEqual({ text: 'one two three', shortened: false });
  });

  it('cuts at a word boundary once the 240-character budget is exceeded', () => {
    const excerpt = `${'a'.repeat(230)} bbbbbbbbbbbbbbbbbbbb`;
    const result = boundExcerpt(excerpt)!;
    expect(result.shortened).toBe(true);
    expect(result.text.endsWith('…')).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(241);
    expect(result.text).not.toContain('b');
  });

  it('cuts a single pathological token with no word boundary near it', () => {
    const excerpt = 'x'.repeat(400);
    const result = boundExcerpt(excerpt)!;
    expect(result.shortened).toBe(true);
    expect(result.text).toBe(`${'x'.repeat(240)}…`);
  });

  it('keeps text exactly at the budget unshortened', () => {
    const excerpt = 'y'.repeat(240);
    const result = boundExcerpt(excerpt)!;
    expect(result.shortened).toBe(false);
    expect(result.text).toBe(excerpt);
  });
});

describe('CitationChip entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CitationChipEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CitationChipEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('opts out of personalization explicitly', () => {
    expect(CitationChipEntry.personalization).toBeNull();
  });

  it('takes no children — a marker projects nothing of its own', () => {
    expect(CitationChipEntry.acceptsChildren).toBe(false);
  });

  it('declares one event: reporting activation, never acting on it', () => {
    expect(Object.keys(CitationChipEntry.events)).toEqual(['CitationActivated']);
    expect(CitationChipEntry.events.CitationActivated?.browserName).toBe('aui-citation-activated');
  });

  it('declares EQUALS emits, in both directions, swept across ready (with and without a source) and every other state', async () => {
    const emitted = new Set<string>();
    for (const props of [
      { claim: 'x'.repeat(300), source: { ...RICH_SOURCE, evidence: { ...RICH_SOURCE.evidence, excerpt: 'y'.repeat(300) } } },
      { source: null },
      { state: 'loading' as const },
      { state: 'streaming' as const },
      { state: 'empty' as const },
      { state: 'error' as const },
      { state: 'offline' as const },
    ]) {
      const el = await mount(props as Partial<CitationChip>);
      for (const part of emittedParts(el)) emitted.add(part);
      el.remove();
    }
    expect(emitted.size).toBeGreaterThan(0);
    expect([...emitted].sort()).toEqual([...CitationChipEntry.parts].sort());
  });

  it('requires ordinal, source (nullable) and state', () => {
    expect(CitationChipEntry.props.safeParse({ source: null, state: 'ready' }).success).toBe(false);
    expect(CitationChipEntry.props.safeParse({ ordinal: 1, state: 'ready' }).success).toBe(false);
    expect(CitationChipEntry.props.safeParse({ ordinal: 1, source: null }).success).toBe(false);
    expect(CitationChipEntry.props.safeParse({ ordinal: 1, source: null, state: 'ready' }).success).toBe(true);
  });

  it('rejects a non-positive ordinal at the schema level too', () => {
    expect(CitationChipEntry.props.safeParse({ ordinal: 0, source: null, state: 'ready' }).success).toBe(false);
    expect(CitationChipEntry.props.safeParse({ ordinal: -2, source: null, state: 'ready' }).success).toBe(false);
  });

  it('rejects an unsafe source url at the schema level', () => {
    const result = CitationChipEntry.props.safeParse({
      ordinal: 1,
      source: { title: 'x', kind: 'cited', url: 'javascript:alert(1)' },
      state: 'ready',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a source with every optional field omitted', () => {
    const result = CitationChipEntry.props.safeParse({
      ordinal: 1,
      source: { title: 'x', kind: 'generated' },
      state: 'ready',
    });
    expect(result.success).toBe(true);
  });

  it('tells a model where the line is against aui-source-chips, because the two look related', () => {
    expect(CitationChipEntry.description).toContain('SourceChips');
    expect(CitationChipEntry.description).toContain('per-answer index');
    expect(CitationChipEntry.description).toContain('per-claim receipt');
  });

  it('previews with the ready state and a fully-populated source', () => {
    const parsed = CitationChipEntry.props.parse(CitationChipEntry.preview?.props);
    expect(parsed.state).toBe('ready');
    expect(parsed.source?.title).toBeTruthy();
  });
});
