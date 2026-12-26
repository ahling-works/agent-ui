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
    const headChanged = `Note. ${TEXT.replace('valve', 'gate')}`;
    expect(locatePassage(headChanged, anchor)).toEqual({ status: 'found', range: find(headChanged, 'The pump', 12) });
  });

  it('does not guess between repeated words', () => {
    expect(locatePassage(TEXT, { quote: 'The pump' })).toEqual({ status: 'ambiguous' });
    expect(locatePassage(TEXT, { quote: 'The pump', start: 0 })).toEqual({ status: 'ambiguous' });
    expect(locatePassage('x. The pump. y. The pump.', anchorPassage(TEXT, find(TEXT, 'The pump')))).toEqual({ status: 'ambiguous' });
  });

  it('does not settle for the same short words in another sentence', () => {
    const anchor = anchorPassage(TEXT, find(TEXT, 'valve'));
    expect(locatePassage('We removed that line. Buy a valve soon.', anchor)).toEqual({ status: 'missing' });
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
