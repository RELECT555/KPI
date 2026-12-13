/** Where a metric card is picked up: the catalog on the right, or the plan on the canvas. */
export type PlanSource = 'catalog' | 'plan';

/** The two places a card can be dropped. */
export type PlanZone = 'canvas' | 'catalog';

/** What a card carries while it is dragged (`data` of `useDraggable`). */
export interface PlanDrag {
  metricId: string;
  from: PlanSource;
}

/** The size of the picked-up card, so the lifted copy under the pointer is as wide as the original. */
export interface ActiveDrag extends PlanDrag {
  width: number | undefined;
}

export type PlanMove = 'add' | 'remove';

/** A catalog card dropped on the canvas joins the plan; a plan card dropped on the catalog leaves it. Anything else is not a move. */
export function planMove(drag: PlanDrag | undefined, zone: PlanZone | undefined): PlanMove | null {
  if (!drag || !zone) return null;
  if (drag.from === 'catalog' && zone === 'canvas') return 'add';
  if (drag.from === 'plan' && zone === 'catalog') return 'remove';
  return null;
}

/** The zone that would take this card: lights up while the card is held. */
export function acceptingZone(drag: PlanDrag | undefined): PlanZone | null {
  if (!drag) return null;
  return drag.from === 'catalog' ? 'canvas' : 'catalog';
}
