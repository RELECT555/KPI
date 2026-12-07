import { useState } from 'react';
import type { ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';
import { useDispatch } from 'react-redux';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { baseApi } from '@/shared/api';
import type { AzurePerson } from '@/shared/api/generated/azure';
import { usersApi, type RosterMember } from '@/shared/api/generated/users';
import { newIdempotencyKey } from '@/shared/api/idempotency';
import { isVersionConflict, parseApiError, useErrorToast } from '@/shared/lib';
import { useTeamMemberAddMutation, useTeamMemberRemoveMutation, useUsersJobTitleSetMutation } from '@/entities/team-member';
import type { Move } from '../lib/drop';

// The dispatch that takes cache patches (thunks of the one root api); the store's own type lives in app/.
type ApiDispatch = ThunkDispatch<{ [baseApi.reducerPath]: ReturnType<typeof baseApi.reducer> }, undefined, UnknownAction>;

/** The team the board shows: the employees of the viewer's department. One cache entry, read and patched by key. */
export const ROSTER_ARGS = { role: 'employee' } as const;

const RESET_REQUIRED = 'user.reset_confirmation_required';

/** A person on their way into the team: drawn in the column they were dropped on until the server has answered. */
export interface Adding {
  person: AzurePerson;
  jobTitleId: string | null;
}

/** A job title change that needs a yes: it resets the member's scores of the active quarter (INV-8). */
export interface ResetPrompt {
  user: RosterMember;
  jobTitleId: string;
  /** How many reviews and scored positions go back to the draft, as the server counted them. */
  affected: { reviews: number; items: number };
}

const count = (value: unknown): number => (typeof value === 'number' ? value : 0);

/**
 * Every drop on the board is one request, saved at once. The screen answers the drop before the server does
 * (`adding`, `moving`, `removing`), and the answer, when it comes, is written into the cache of the list so the
 * card does not flicker while the list is read again. A refusal puts the card back and says why.
 *
 * The answers are plain users and the list holds roster members (a user and the picture kept for them), so what
 * goes into the cache keeps the picture the card already had: a drop never changes it.
 */
export function useComposeTeam() {
  const { t } = useTranslation('teamBoard');
  const dispatch = useDispatch<ApiDispatch>();
  const notifyError = useErrorToast();
  const [addMember] = useTeamMemberAddMutation();
  const [setJobTitle] = useUsersJobTitleSetMutation();
  const [removeMember] = useTeamMemberRemoveMutation();

  const [adding, setAdding] = useState<Adding[]>([]);
  const [moving, setMoving] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState<string[]>([]);
  // azure person id -> e-mail: hidden from the Azure list until the list itself is read again without them.
  const [added, setAdded] = useState<Record<string, string>>({});
  const [prompt, setPrompt] = useState<ResetPrompt | null>(null);

  const patchRoster = (recipe: (draft: RosterMember[]) => void) => {
    dispatch(usersApi.util.updateQueryData('usersList', ROSTER_ARGS, recipe));
  };
  const clearMoving = (userId: string) =>
    setMoving((current) => {
      const { [userId]: _gone, ...rest } = current;
      return rest;
    });

  async function add(person: AzurePerson, jobTitleId: string | null) {
    setAdding((list) => [...list, { person, jobTitleId }]);
    try {
      const user = await addMember({
        'idempotency-key': newIdempotencyKey(),
        teamMemberAddBodyInput: { azurePersonId: person.id, role: 'employee', ...(jobTitleId === null ? {} : { jobTitleId }) },
      }).unwrap();
      patchRoster((draft) => {
        // The picture is the one the person had on the list they were dragged from.
        if (!draft.some((u) => u.id === user.id)) draft.push({ ...user, avatar: person.avatar });
      });
      setAdded((map) => ({ ...map, [person.id]: person.email }));
    } catch (failure) {
      notifyError(failure);
    } finally {
      setAdding((list) => list.filter((item) => item.person.id !== person.id));
    }
  }

  async function move(user: RosterMember, jobTitleId: string, confirmReset = false) {
    setMoving((current) => ({ ...current, [user.id]: jobTitleId }));
    try {
      const updated = await setJobTitle({
        id: user.id,
        ...(confirmReset ? { confirmReset: 'true' as const } : {}),
        userJobTitleBodyInput: { jobTitleId, version: user.version },
      }).unwrap();
      patchRoster((draft) => {
        const at = draft.findIndex((u) => u.id === updated.id);
        const current = draft[at];
        if (current) draft[at] = { ...updated, avatar: current.avatar };
      });
    } catch (failure) {
      const { code, meta } = parseApiError(failure);
      if (code === RESET_REQUIRED) {
        // Nothing is lost yet: the card stays where it was dropped while the question is asked.
        const affected = (meta['affected'] ?? {}) as Record<string, unknown>;
        setPrompt({ user, jobTitleId, affected: { reviews: count(affected['reviews']), items: count(affected['items']) } });
        return;
      }
      if (isVersionConflict(failure)) {
        toast.error(t('toast.conflict'));
        dispatch(baseApi.util.invalidateTags(['Team']));
      } else {
        notifyError(failure);
      }
    }
    clearMoving(user.id);
  }

  async function remove(user: RosterMember) {
    setRemoving((list) => [...list, user.id]);
    try {
      await removeMember({ id: user.id }).unwrap();
      patchRoster((draft) => {
        const at = draft.findIndex((u) => u.id === user.id);
        if (at >= 0) draft.splice(at, 1);
      });
      // The person is on the Azure list again: let it show.
      setAdded((map) => Object.fromEntries(Object.entries(map).filter(([, email]) => email !== user.email)));
    } catch (failure) {
      notifyError(failure);
    } finally {
      setRemoving((list) => list.filter((id) => id !== user.id));
    }
  }

  return {
    adding,
    moving,
    removing,
    added,
    prompt,
    /** Carry out what a drop (or its keyboard twin) asked for. */
    run: (plan: Move) => {
      if (plan.type === 'add') void add(plan.person, plan.jobTitleId);
      else if (plan.type === 'move') void move(plan.user, plan.jobTitleId);
      else void remove(plan.user);
    },
    confirmReset: () => {
      const asked = prompt;
      setPrompt(null);
      if (asked) void move(asked.user, asked.jobTitleId, true);
    },
    cancelReset: () => {
      if (prompt) clearMoving(prompt.user.id);
      setPrompt(null);
    },
  };
}
