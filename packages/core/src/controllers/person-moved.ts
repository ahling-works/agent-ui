/**
 * Calls back once, when the person next focuses or presses anything on the
 * page. Focus on `<body>` alone does not say whether a render dropped it or
 * the person clicked the empty page; this does. Returns a way to stop.
 */
export function whenPersonMoves(page: Document, moved: () => void): () => void {
  const watch = new AbortController();
  const stop = () => watch.abort();
  for (const type of ['focusin', 'pointerdown', 'keydown'] as const) {
    page.addEventListener(type, () => { stop(); moved(); }, { capture: true, signal: watch.signal });
  }
  return stop;
}
