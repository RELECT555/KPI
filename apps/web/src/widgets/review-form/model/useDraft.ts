import { useState } from 'react';
import type { OwnReview } from '@/entities/review';
import { draftFromReview, isDirty, newManualItem, type DraftItem, type SelfDraft } from '../lib/draft';

/**
 * Несохранённый ввод формы поверх серверной оценки (FE-INV-1: черновик — не копия серверного значения).
 * Когда сервер прислал новую версию, а ввод не тронут, форма просто показывает её. Если ввод есть, он
 * ОСТАЁТСЯ — так конфликт версий не стирает набранное (docs/frontend/01-overview.md §5).
 */
export function useDraft(review: OwnReview) {
  const [state, setState] = useState(() => ({ base: review, draft: draftFromReview(review) }));
  let current = state;
  if (state.base !== review) {
    // Derived from props during render (not an effect): no frame with a stale form.
    current = { base: review, draft: isDirty(state.draft, state.base) ? state.draft : draftFromReview(review) };
    setState(current);
  }

  const update = (change: (draft: SelfDraft) => SelfDraft) => setState((s) => ({ ...s, draft: change(s.draft) }));

  return {
    draft: current.draft,
    dirty: isDirty(current.draft, review),
    setComment: (comment: string) => update((d) => ({ ...d, comment })),
    patchItem: (id: string, patch: Partial<Omit<DraftItem, 'id' | 'criterionId'>>) =>
      update((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) })),
    addItem: (criterionId: string) => update((d) => ({ ...d, items: [...d.items, newManualItem(criterionId)] })),
    removeItem: (id: string) => update((d) => ({ ...d, items: d.items.filter((i) => i.id !== id) })),
    /** «Принять чужое»: выбросить ввод и показать то, что на сервере. */
    reset: () => setState({ base: review, draft: draftFromReview(review) }),
  };
}
