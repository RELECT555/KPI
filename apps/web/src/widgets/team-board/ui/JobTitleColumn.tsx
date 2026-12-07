import type { ReactNode } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { planDrop, type DragData, type DropData } from '@/features/compose-team';

interface Props {
  /** `null` is the column of people without a job title. */
  jobTitleId: string | null;
  name: string;
  count: number;
  /** What is being dragged now, if anything: the column lights up when it would take it. */
  dragging: DragData | null;
  children: ReactNode;
}

/** One job title of the board: a place to drop people, and the people who have it. */
export function JobTitleColumn({ jobTitleId, name, count, dragging, children }: Props) {
  const { t } = useTranslation('teamBoard');
  const drop: DropData = { kind: 'column', jobTitleId };
  const { setNodeRef, isOver } = useDroppable({ id: `column:${jobTitleId ?? 'none'}`, data: drop });
  const accepts = dragging !== null && planDrop(dragging, drop) !== null;

  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className={cn(
        'flex min-w-60 flex-1 basis-60 flex-col gap-2 rounded-xl border bg-surface-hover p-2 transition-colors duration-(--motion-fast)',
        accepts && 'border-dashed border-primary/60',
        accepts && isOver && 'border-solid border-primary bg-primary-subtle',
        dragging !== null && !accepts && 'opacity-50',
      )}
    >
      <header className="flex items-center justify-between px-1 pt-0.5">
        <h2 className="truncate text-sm font-semibold">{name}</h2>
        <span className="rounded-md bg-background px-1.5 text-xs text-muted-foreground tabular-nums">{count}</span>
      </header>
      <ul className="flex min-h-20 flex-col gap-2">
        {children}
        {count === 0 ? (
          <li className="flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
            {t('board.empty')}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
