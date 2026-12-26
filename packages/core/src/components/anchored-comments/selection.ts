import type { PassageRange } from '../../passage-anchor.js';

export type Word = PassageRange & { readonly block: number };

/** Every word, in order, with the paragraph it is in. */
export function wordsIn(text: string, blocks: readonly PassageRange[], locale: string): readonly Word[] {
  const segmenter = new Intl.Segmenter(locale, { granularity: 'word' });
  return blocks.flatMap(({ start, end }, block) =>
    [...segmenter.segment(text.slice(start, end))]
      .filter((part) => part.isWordLike)
      .map((part) => ({ start: start + part.index, end: start + part.index + part.segment.length, block })),
  );
}

/**
 * What the browser has selected, seen from inside `root`.
 *
 * Two ways, because a selection in a shadow root was specified late: the
 * current method, and the older one on the root.
 */
function selectedRange(root: ShadowRoot): AbstractRange | undefined {
  const selection = root.ownerDocument.getSelection() as (Selection & { getComposedRanges?: (options: object) => readonly StaticRange[] }) | null;
  // An earlier form of the method takes the roots themselves, and refuses the first call.
  for (const options of [{ shadowRoots: [root] }, root]) {
    try {
      const range = selection?.getComposedRanges?.(options)[0];
      if (range) return range;
    } catch {
      // Try the next way.
    }
  }
  const inner = (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() ?? selection;
  return inner?.rangeCount ? inner.getRangeAt(0) : undefined;
}

/**
 * The selected part of the text drawn in `region`, without its outer blanks,
 * or undefined when neither end of the selection is in it.
 */
export function readSelection(root: ShadowRoot, region: HTMLElement, text: string): PassageRange | undefined {
  const selected = selectedRange(root);
  if (!selected || selected.collapsed) return undefined;
  const { startContainer, startOffset, endContainer, endOffset } = selected;
  const [from, to] = [region.contains(startContainer), region.contains(endContainer)];
  if (!from && !to) return undefined;
  // An end outside the text: the selection runs in from above or out below.
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(region);
  if (from) range.setStart(startContainer, startOffset);
  if (to) range.setEnd(endContainer, endOffset);

  const runs = [...region.querySelectorAll<HTMLElement>('[data-start]')].filter((run) => range.intersectsNode(run));
  const first = runs[0];
  const last = runs.at(-1);
  if (!first || !last) return undefined;
  const start = Number(first.dataset.start) + (first.firstChild === startContainer ? startOffset : 0);
  const end = Number(last.dataset.start) + (last.firstChild === endContainer ? endOffset : last.textContent!.length);
  const words = /\S(?:[^]*\S)?/u.exec(text.slice(start, end));
  return words ? { start: start + words.index, end: start + words.index + words[0].length } : undefined;
}
