/**
 * Calls back once, when the person next focuses or presses anything on the
 * page. Focus on `<body>` alone does not say whether a render dropped it or
 * the person clicked the empty page; this does. A key still held from before
 * is not a new press. Returns a way to stop.
 */
export function whenPersonMoves(page: Document, moved: () => void): () => void {
  const watch = new AbortController();
  const stop = () => watch.abort();
  for (const type of ['focusin', 'pointerdown', 'keydown'] as const) {
    page.addEventListener(type, (event) => {
      if (event instanceof KeyboardEvent && event.repeat) return;
      stop();
      moved();
    }, { capture: true, signal: watch.signal });
  }
  return stop;
}

/** Whether no control on the page holds focus. A sibling in the same shadow tree sends the page no `focusin`, but shows here. */
export function focusIsNowhere(page: Document): boolean {
  return page.activeElement === null || page.activeElement === page.body;
}
