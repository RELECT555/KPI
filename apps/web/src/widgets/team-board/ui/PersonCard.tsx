import { useDraggable } from '@dnd-kit/core';
import { GripVerticalIcon, PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import type { AzurePerson } from '@/shared/api/generated/azure';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/shared/ui';
import type { DragData } from '@/features/compose-team';
import { CardIdentity } from './CardIdentity';
import type { JobTitleOption } from './MemberCard';

interface Props {
  person: AzurePerson;
  jobTitles: readonly JobTitleOption[];
  onAdd: (jobTitleId: string | null) => void;
}

/** A person of the Azure list: dragged onto a column of the board, or added from the «+» menu (the keyboard's way). */
export function PersonCard({ person, jobTitles, onAdd }: Props) {
  const { t } = useTranslation('teamBoard');
  const data: DragData = { kind: 'person', person };
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `person:${person.id}`, data });

  return (
    <li
      ref={setNodeRef}
      {...listeners}
      className={cn('flex cursor-grab touch-manipulation items-center gap-1.5 rounded-lg border bg-background py-2 pr-1 pl-1 shadow-xs select-none', isDragging && 'opacity-30')}
    >
      <GripVerticalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <CardIdentity name={person.name} email={person.email} avatar={person.avatar} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8" aria-label={t('person.add', { name: person.name })}>
            <PlusIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>{t('person.add_as')}</DropdownMenuLabel>
          {jobTitles.map((title) => (
            <DropdownMenuItem key={title.id} onSelect={() => onAdd(title.id)}>
              {title.name}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={() => onAdd(null)}>{t('board.no_title')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** What follows the pointer while a card is dragged: the same face, lifted. */
export function CardPreview({ name, email, avatar }: { name: string; email: string; avatar?: string | null }) {
  return (
    <div className="flex w-64 max-w-[85vw] cursor-grabbing items-center gap-1.5 rounded-lg border bg-background py-2 pr-3 pl-1 shadow-float">
      <GripVerticalIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <CardIdentity name={name} email={email} avatar={avatar} />
    </div>
  );
}
