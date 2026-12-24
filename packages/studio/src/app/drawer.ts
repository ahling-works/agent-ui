/** Swiping the narrow layout's drawer closed by its top edge. Pressing the handle closes it too. */

export type DrawerHooks = {
  readonly signal: AbortSignal;
  readonly drawer: () => HTMLElement | null;
  readonly close: () => void;
};

/** Letting go past this share of its height closes the drawer. */
const FAR_ENOUGH = 0.28;
/** A press that wobbles is still a press. */
const SLIP = 4;
/** Pixels per millisecond that count as a flick, whatever the distance. */
const FLICK = 0.5;

type Pull = { readonly pointerId: number; readonly startY: number; readonly startedAt: number; distance: number };

export function installDrawer(root: HTMLElement, { signal, drawer, close }: DrawerHooks): void {
  let pull: Pull | undefined;

  function release(event: PointerEvent): void {
    if (!pull || event.pointerId !== pull.pointerId) return;
    const { distance, startedAt } = pull;
    pull = undefined;
    const panel = drawer();
    if (!panel) return;
    delete panel.dataset['pulled'];
    panel.style.removeProperty('--pull');
    const speed = distance / Math.max(1, event.timeStamp - startedAt);
    if (event.type === 'pointerup' && (distance > panel.offsetHeight * FAR_ENOUGH || speed > FLICK)) close();
  }

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !(event.target as Element).closest('.drawer-handle')) return;
    pull = { pointerId: event.pointerId, startY: event.clientY, startedAt: event.timeStamp, distance: 0 };
  }, { signal });
  root.addEventListener('pointermove', (event) => {
    const panel = drawer();
    if (!pull || !panel || event.pointerId !== pull.pointerId) return;
    pull.distance = Math.max(0, event.clientY - pull.startY);
    if (pull.distance <= SLIP && !panel.dataset['pulled']) return;
    root.setPointerCapture(event.pointerId);
    panel.dataset['pulled'] = 'true';
    panel.style.setProperty('--pull', `${pull.distance}px`);
  }, { signal });
  root.addEventListener('pointerup', release, { signal });
  root.addEventListener('pointercancel', release, { signal });
}
