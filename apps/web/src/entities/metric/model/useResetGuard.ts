import { useCallback, useState } from 'react';
import { parseApiError } from '@/shared/lib';
import type { ResetAffected } from './types';

export const RESET_REQUIRED = 'metric.reset_confirmation_required';

type Action = (confirmReset: boolean) => Promise<void>;

interface Pending {
  affected: ResetAffected;
  action: Action;
  onError: (error: unknown) => void;
}

const count = (value: unknown): number => (typeof value === 'number' ? value : 0);

function affectedOf(meta: Record<string, unknown>): ResetAffected {
  const raw = (meta['affected'] ?? {}) as Record<string, unknown>;
  return { employees: count(raw['employees']), reviews: count(raw['reviews']), items: count(raw['items']) };
}

export interface ResetGuard {
  /** Present while the person is asked to confirm. */
  pending: ResetAffected | undefined;
  busy: boolean;
  /**
   * Run `action(false)`. When the server answers `metric.reset_confirmation_required`
   * (INV-8) nothing is lost yet: the guard keeps the action, `pending` says what
   * would be reset, and `confirm()` runs the SAME action with the flag set.
   * Every other failure goes to `onError`.
   */
  run: (action: Action, onError: (error: unknown) => void) => Promise<void>;
  confirm: () => Promise<void>;
  cancel: () => void;
}

/** The two-step "tell me what this would reset, then do it" of every destructive metric write. */
export function useResetGuard(): ResetGuard {
  const [pending, setPending] = useState<Pending | undefined>();
  const [busy, setBusy] = useState(false);

  const run = useCallback<ResetGuard['run']>(async (action, onError) => {
    try {
      await action(false);
    } catch (error) {
      const { code, meta } = parseApiError(error);
      if (code === RESET_REQUIRED) setPending({ affected: affectedOf(meta), action, onError });
      else onError(error);
    }
  }, []);

  const confirm = useCallback(async () => {
    if (!pending) return;
    setBusy(true);
    try {
      await pending.action(true);
    } catch (error) {
      pending.onError(error);
    } finally {
      setBusy(false);
      setPending(undefined);
    }
  }, [pending]);

  const cancel = useCallback(() => setPending(undefined), []);

  return { pending: pending?.affected, busy, run, confirm, cancel };
}
