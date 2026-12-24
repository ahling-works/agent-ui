/**
 * Enter in a text box, as a form would take it.
 *
 * There are no `<form>` elements in the builder: apps show it in a sandboxed
 * frame, and without `allow-forms` the browser drops a submit silently.
 */
export function onEnter(run: () => void): (event: KeyboardEvent) => void {
  return (event) => {
    if (event.key !== 'Enter' || event.isComposing || event.shiftKey) return;
    event.preventDefault();
    run();
  };
}
