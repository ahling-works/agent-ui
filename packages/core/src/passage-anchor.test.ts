import { describe, expect, it } from 'vitest';
import { anchorPassage, firstTwo, locatePassage } from './passage-anchor.js';

const TEXT = 'The pump starts at noon. The valve opens. The pump stops at one.';
const find = (text: string, part: string, from = 0) => {
  const start = text.indexOf(part, from);
  return { start, end: start + part.length };
};

describe('locatePassage', () => {
  it('finds an unchanged passage where it was', () => {
    const range = find(TEXT, 'valve opens');
    expect(locatePassage(TEXT, anchorPassage(TEXT, range))).toEqual({ status: 'found', range });
  });

  it('follows a passage that moved', () => {
    const anchor = anchorPassage(TEXT, find(TEXT, 'valve opens'));
    const moved = `A new first line. ${TEXT}`;
    expect(locatePassage(moved, anchor)).toEqual({ status: 'found', range: find(moved, 'valve opens') });
  });

  it('tells repeated words apart by what stands beside them', () => {
    const second = find(TEXT, 'The pump', 5);
    const anchor = anchorPassage(TEXT, second);
    const moved = `Note. ${TEXT}`;
    expect(locatePassage(moved, anchor)).toEqual({ status: 'found', range: find(moved, 'The pump', 12) });
  });

  it('knows a passage by one side when that side is long enough to be proof', () => {
    const long = `${TEXT} Nobody may enter the pump room while it runs.`;
    const anchor = anchorPassage(long, find(long, 'The pump', 5));
    const headChanged = `Note. ${long.replace('valve', 'gate')}`;
    expect(locatePassage(headChanged, anchor)).toEqual({ status: 'found', range: find(headChanged, 'The pump', 12) });
    const tailChanged = `Note. ${long.replace('at one', 'at two')}`;
    expect(locatePassage(tailChanged, anchor)).toEqual({ status: 'found', range: find(tailChanged, 'The pump', 12) });
  });

  it.each([
    ['The fee is refundable.\n\nCancel in writing. If you are late, The fee doubles.', 'fee', 'Cancel in writing. If you are late, The fee doubles.'],
    ['Pay the fee.\n\nVisitors wear a badge.', 'badge', 'Pay the fee.\n\nStaff may lend a badge.'],
    ['Adults must sign in before entry.\n\nChildren must sign in before visiting.', 'sign in', 'Children must sign in before visiting.'],
    ['Members must pay a deposit of 50 euros.\n\nGuests must pay a deposit of 50 dollars.', '50', 'Guests must pay a deposit of 50 dollars.'],
  ])('does not move a passage to another sentence on a few shared characters: %s', (before, part, after) => {
    expect(locatePassage(after, anchorPassage(before, find(before, part)))).toEqual({ status: 'uncertain' });
  });

  it('does not guess between repeated words', () => {
    expect(locatePassage(TEXT, { quote: 'The pump' })).toEqual({ status: 'uncertain' });
    expect(locatePassage(TEXT, { quote: 'The pump', start: 0 })).toEqual({ status: 'uncertain' });
    expect(locatePassage('x. The pump. y. The pump.', anchorPassage(TEXT, find(TEXT, 'The pump')))).toEqual({ status: 'uncertain' });
  });

  it('does not settle for the same short words in another sentence', () => {
    const anchor = anchorPassage(TEXT, find(TEXT, 'valve'));
    expect(locatePassage('We removed that line. Buy a valve soon.', anchor)).toEqual({ status: 'uncertain' });
    expect(locatePassage('We removed that line.', anchor)).toEqual({ status: 'missing' });
  });

  it('does not believe a place whose words changed', () => {
    const anchor = anchorPassage(TEXT, find(TEXT, 'valve opens'));
    expect(locatePassage(TEXT.replace('valve opens', 'valve OPENS'), anchor)).toEqual({ status: 'missing' });
    expect(locatePassage('', anchor)).toEqual({ status: 'missing' });
  });

  it('finds the start and the end of a text', () => {
    for (const part of ['The pump starts', 'stops at one.']) {
      const range = find(TEXT, part);
      expect(locatePassage(TEXT, anchorPassage(TEXT, range))).toEqual({ status: 'found', range });
    }
  });
});

describe('firstTwo', () => {
  it('counts overlapping places', () => {
    expect(firstTwo('aaaa', 'aaa')).toEqual([0, 1]);
    expect(firstTwo('abcabd', 'abd')).toEqual([3]);
    expect(firstTwo('ab', '')).toEqual([]);
  });

  it('does work in step with the length of the text, however repetitive', () => {
    // Counts reads instead of timing them, so a slow machine cannot change the answer.
    let count = 0;
    const counted = (source: string) =>
      ({ length: source.length, charCodeAt: (at: number) => ((count += 1), source.charCodeAt(at)) }) as unknown as string;
    expect(firstTwo(counted('a'.repeat(100_000)), counted(`${'a'.repeat(1_500)}b`))).toEqual([]);
    expect(count).toBeLessThan(5 * 100_000);
  });
});

describe('the edges of the context', () => {
  it('never cuts an emoji in half', () => {
    const side = '😀'.repeat(40);
    const text = `${side}a quote${side}`;
    const start = text.indexOf('a quote');
    const cut = anchorPassage(`x${text}y`, { start: start + 1, end: start + 8 });
    const odd = anchorPassage(`${side}.a quote.${side}`, { start: 81, end: 88 });
    for (const { prefix, suffix } of [cut, odd]) {
      expect(() => encodeURIComponent(prefix)).not.toThrow();
      expect(() => encodeURIComponent(suffix)).not.toThrow();
    }
    expect(locatePassage(`${side}.a quote.${side}`, odd).status).toBe('found');
  });

  it.each([[31, 'uncertain'], [32, 'found']])('takes %i characters on one side as %s', (length, status) => {
    const suffix = 'abcdefghijklmnopqrstuvwxyz0123456789'.slice(0, length);
    expect(locatePassage(`new words quote${suffix}`, { quote: 'quote', prefix: 'old words ', suffix }).status).toBe(status);
  });
});
