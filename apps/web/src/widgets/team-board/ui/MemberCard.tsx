import { useDraggable } from '@dnd-kit/core';
import { EllipsisIcon, GripVerticalIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { RosterMember } from '@/shared/api/generated/users';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui';
import type { DragData } from '@/features/compose-team';
import { CardIdentity } from './CardIdentity';

export interface JobTitleOption {
  id: string;
  name: string;
}

interface Props {
  user: RosterMember;
  jobTitles: readonly JobTitleOption[];
  /** A request for this member is on its way: the card is not draggable and says so. */
  busy: boolean;
  onMove: (jobTitleId: string) => void;
  onRemove: () => void;
}

/**
 * A member of the team on the board. The pointer drags the whole card; the keyboard (and a finger that prefers a
 * menu) has the same moves in the «⋯» menu, so nothing here needs a drag.
 */
export function MemberCard({ user, jobTitles, busy, onMove, onRemove }: Props) {
  const { t } = useTranslation('teamBoard');
  const data: DragData = { kind: 'member', user };
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `member:${user.id}`, data, disabled: busy });
  const pending = user.status === 'pending';

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      aria-busy={busy || undefined}
      className={cn(
        'flex touch-manipulation items-center gap-1.5 rounded-lg border bg-background py-2 pr-1 pl-1 shadow-xs select-none',
        busy ? 'opacity-60' : 'cursor-grab',
        isDragging && 'opacity-30',
      )}
    >
      <GripVerticalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <CardIdentity
        name={user.displayName}
        email={user.email}
        avatar={user.avatar}
        note={
          pending ? (
            <span className="mt-1 inline-flex w-fit items-center rounded-md bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning">{t('card.status.pending')}</span>
          ) : null
        }
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label={t('card.menu', { name: user.displayName })} disabled={busy}>
            <EllipsisIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {jobTitles.length > 0 ? (
            <>
              <DropdownMenuLabel>{t('card.move_to')}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={user.jobTitleId ?? ''} onValueChange={onMove}>
                {jobTitles.map((title) => (
                  <DropdownMenuRadioItem key={title.id} value={title.id}>
                    {title.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </>
          ) : null}
          {pending ? (
            <>
              {jobTitles.length > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem onSelect={onRemove}>{t('card.remove')}</DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
