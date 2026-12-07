import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { LoaderCircleIcon, UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { RosterMember } from '@/shared/api/generated/users';
import { Button, ConfirmDialog, Skeleton, StateMessage } from '@/shared/ui';
import { useMe } from '@/entities/account';
import { useJobTitlesListQuery } from '@/entities/directory';
import { Can } from '@/entities/permission';
import { useUsersListQuery } from '@/entities/team-member';
import { planDrop, ROSTER_ARGS, useComposeTeam, type DragData, type DropData } from '@/features/compose-team';
import { CardIdentity } from './CardIdentity';
import { JobTitleColumn } from './JobTitleColumn';
import { MemberCard } from './MemberCard';
import { CardPreview } from './PersonCard';
import { PeoplePanel } from './PeoplePanel';

// What is under the pointer wins; a card held over a gap falls back to the column it overlaps most.
const collision: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

const byName = (a: RosterMember, b: RosterMember) => a.displayName.localeCompare(b.displayName, 'ru');

interface Props {
  panelOpen: boolean;
  onClosePanel: () => void;
}

/**
 * The board of the team: a column for every job title, and at the right the people of Azure DevOps. A person is
 * dropped on a column to join the team with that title, members are dropped on other columns to change it, and a
 * pending member dropped back on the list leaves the team. Each drop is saved at once (`useComposeTeam`).
 */
export function TeamBoard({ panelOpen, onClosePanel }: Props) {
  const { t } = useTranslation('teamBoard');
  const me = useMe();
  const users = useUsersListQuery(ROSTER_ARGS);
  const titles = useJobTitlesListQuery({});
  const compose = useComposeTeam();
  const [dragging, setDragging] = useState<DragData | null>(null);

  const sensors = useSensors(
    // A few pixels before a drag starts, so a click on the menu is still a click.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // A finger holds for a moment first: a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );

  const members = useMemo(() => (users.data ?? []).filter((user) => user.status !== 'deactivated').sort(byName), [users.data]);

  const onDragStart = (event: DragStartEvent) => setDragging((event.active.data.current as DragData | undefined) ?? null);
  const onDragEnd = (event: DragEndEvent) => {
    setDragging(null);
    const plan = planDrop(event.active.data.current as DragData | undefined, event.over?.data.current as DropData | undefined);
    if (plan) compose.run(plan);
  };

  if (me.data?.isAdmin === true && me.data.departmentId === null) {
    return <StateMessage icon={<UsersRoundIcon aria-hidden />} title={t('department.required_title')} description={t('department.required_description')} />;
  }
  if (users.isLoading || titles.isLoading || me.isLoading) {
    return (
      <div className="flex gap-3" aria-busy="true" role="status" aria-label={t('board.loading')}>
        <Skeleton className="h-64 min-w-60 flex-1" />
        <Skeleton className="h-64 min-w-60 flex-1" />
        <Skeleton className="h-64 min-w-60 flex-1" />
      </div>
    );
  }
  if (!users.data || !titles.data) {
    return (
      <StateMessage
        role="alert"
        title={t('board.load_failed')}
        action={
          <Button
            variant="outline"
            onClick={() => {
              void users.refetch();
              void titles.refetch();
            }}
          >
            {t('board.retry')}
          </Button>
        }
      />
    );
  }

  const jobTitles = titles.data;
  // A member is drawn where the drop put them until the server has answered.
  const titleOf = (user: RosterMember) => compose.moving[user.id] ?? user.jobTitleId;
  const columns: Array<{ id: string | null; name: string }> = [{ id: null, name: t('board.no_title') }, ...jobTitles.map((title) => ({ id: title.id, name: title.name }))];

  const preview =
    dragging?.kind === 'person' ? (
      <CardPreview name={dragging.person.name} email={dragging.person.email} avatar={dragging.person.avatar} />
    ) : dragging ? (
      <CardPreview name={dragging.user.displayName} email={dragging.user.email} avatar={dragging.user.avatar} />
    ) : null;

  return (
    <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {jobTitles.length === 0 ? (
            <p className="rounded-lg bg-surface-hover p-3 text-sm">
              {t('board.no_titles')}{' '}
              <Can action="directory.manage">
                <Link to="/admin/directories/job-titles" className="font-medium text-primary underline-offset-2 hover:underline">
                  {t('board.no_titles_link')}
                </Link>
              </Can>
            </p>
          ) : null}
          <div className="flex gap-3 overflow-x-auto pb-2" role="group" aria-label={t('board.label')}>
            {columns.map((column) => {
              const here = members.filter((user) => (titleOf(user) ?? null) === column.id);
              const arriving = compose.adding.filter((item) => item.jobTitleId === column.id);
              return (
                <JobTitleColumn key={column.id ?? 'none'} jobTitleId={column.id} name={column.name} count={here.length + arriving.length} dragging={dragging}>
                  {here.map((user) => (
                    <MemberCard
                      key={user.id}
                      user={user}
                      jobTitles={jobTitles}
                      busy={user.id in compose.moving || compose.removing.includes(user.id)}
                      onMove={(jobTitleId) => jobTitleId !== user.jobTitleId && compose.run({ type: 'move', user, jobTitleId })}
                      onRemove={() => compose.run({ type: 'remove', user })}
                    />
                  ))}
                  {arriving.map(({ person }) => (
                    <li key={person.id} aria-busy="true" className="flex items-center gap-2 rounded-lg border bg-background py-2 pr-2 pl-3 opacity-60">
                      <CardIdentity name={person.name} email={person.email} avatar={person.avatar} />
                      <LoaderCircleIcon className="size-4 shrink-0 animate-spin text-muted-foreground" aria-label={t('card.saving')} />
                    </li>
                  ))}
                </JobTitleColumn>
              );
            })}
          </div>
        </div>
        {panelOpen ? (
          <PeoplePanel
            dragging={dragging}
            onClose={onClosePanel}
            hidden={compose.added}
            jobTitles={jobTitles}
            onAdd={(person, jobTitleId) => compose.run({ type: 'add', person, jobTitleId })}
          />
        ) : null}
      </div>
      <DragOverlay dropAnimation={null}>{preview}</DragOverlay>
      <ConfirmDialog
        open={compose.prompt !== null}
        onOpenChange={(open) => !open && compose.cancelReset()}
        title={t('reset.title')}
        description={
          compose.prompt
            ? t('reset.description', { name: compose.prompt.user.displayName, reviews: compose.prompt.affected.reviews, items: compose.prompt.affected.items })
            : ''
        }
        confirm={t('reset.confirm')}
        cancel={t('reset.cancel')}
        onConfirm={compose.confirmReset}
      />
    </DndContext>
  );
}
