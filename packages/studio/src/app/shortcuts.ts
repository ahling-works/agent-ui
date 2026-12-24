/** What a key press means while the recipe or its outline has the focus. */

export type Shortcut = 'undo' | 'redo' | 'duplicate' | 'move-up' | 'move-down' | 'next' | 'previous' | 'remove' | 'select-parent';

const WITH_COMMAND: Readonly<Record<string, Shortcut>> = { z: 'undo', y: 'redo', d: 'duplicate' };
const ON_A_PART: Readonly<Record<string, Shortcut>> = { ArrowUp: 'previous', ArrowDown: 'next', Delete: 'remove', Backspace: 'remove', Escape: 'select-parent' };
const WITH_ALT: Readonly<Record<string, Shortcut>> = { ArrowUp: 'move-up', ArrowDown: 'move-down' };

export function shortcutFor(event: KeyboardEvent): Shortcut | undefined {
  const target = event.target as Element;
  // A text field keeps its own keys, undo included.
  if (target.closest('input, textarea, select')) return undefined;
  if (event.metaKey || event.ctrlKey) {
    const shortcut = WITH_COMMAND[event.key.toLowerCase()];
    return shortcut === 'undo' && event.shiftKey ? 'redo' : shortcut;
  }
  if (!target.closest('.canvas, .outline')) return undefined;
  return event.altKey ? WITH_ALT[event.key] : ON_A_PART[event.key];
}
