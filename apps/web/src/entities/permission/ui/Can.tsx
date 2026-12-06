import type { ReactNode } from 'react';
import { useCan } from '../model/hooks';

/**
 * Renders children only when the action is allowed. An unavailable action is
 * ABSENT from the DOM, never disabled (FE-INV-5): a greyed control announces
 * an action the user cannot have.
 */
export function Can({ action, children }: { action: string; children: ReactNode }) {
  return useCan(action) ? <>{children}</> : null;
}
