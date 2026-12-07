import { useEffect, useRef, useState } from 'react';
import { useDroppable } from '@dnd-kit/core';
import { SearchIcon, UsersRoundIcon, XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { cn } from '@/shared/lib';
import type { AzurePerson } from '@/shared/api/generated/azure';
import { Button, Input, Label, Skeleton, StateMessage } from '@/shared/ui';
import { useAzurePeopleListQuery } from '@/entities/azure-person';
import { planDrop, type DragData, type DropData } from '@/features/compose-team';
import { PersonCard } from './PersonCard';
import type { JobTitleOption } from './MemberCard';

const PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 300;
/** The next page is asked for a little before its sentinel is on screen, so the end of the list never shows. */
const PREFETCH_MARGIN = '400px';

const args = (q: string, cursor?: string) => ({ q: q === '' ? undefined : q, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });

interface Common {
  /** Azure ids that were just added: hidden until the list is read again without them. */
  hidden: Record<string, string>;
  jobTitles: readonly JobTitleOption[];
  onAdd: (person: AzurePerson, jobTitleId: string | null) => void;
}

function Cards({ items, hidden, jobTitles, onAdd }: Common & { items: AzurePerson[] }) {
  return (
    <>
      {items
        .filter((person) => !(person.id in hidden))
        .map((person) => (
          <PersonCard key={person.id} person={person} jobTitles={jobTitles} onAdd={(titleId) => onAdd(person, titleId)} />
        ))}
    </>
  );
}

/** The next page: asked for by itself when the end comes near, or by the button (and for keyboards). */
function NextPage({ q, cursor, ...common }: Common & { q: string; cursor: string }) {
  const { t } = useTranslation('teamBoard');
  const [requested, setRequested] = useState(false);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const element = sentinel.current;
    if (requested || !element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setRequested(true), { rootMargin: PREFETCH_MARGIN });
    observer.observe(element);
    return () => observer.disconnect();
  }, [requested]);

  return requested ? (
    <LoadedPage q={q} cursor={cursor} {...common} />
  ) : (
    <li ref={sentinel} className="flex justify-center py-2">
      <Button size="sm" variant="outline" onClick={() => setRequested(true)}>
        {t('panel.more')}
      </Button>
    </li>
  );
}

function LoadedPage({ q, cursor, ...common }: Common & { q: string; cursor: string }) {
  const { t } = useTranslation('teamBoard');
  const query = useAzurePeopleListQuery(args(q, cursor));
  if (query.isLoading) {
    return (
      <li aria-busy="true" className="py-1">
        <Skeleton className="h-12 w-full" />
      </li>
    );
  }
  if (!query.data) {
    return (
      <li className="flex justify-center py-2">
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          {t('panel.retry')}
        </Button>
      </li>
    );
  }
  return (
    <>
      <Cards items={query.data.items} {...common} />
      {query.data.nextCursor === null ? null : <NextPage q={q} cursor={query.data.nextCursor} {...common} />}
    </>
  );
}

interface Props extends Common {
  /** What is being dragged now: a pending member over the panel means «take them out of the team». */
  dragging: DragData | null;
  onClose: () => void;
}

/** The right-hand window: the people of Azure DevOps who are not in a team yet. Also a drop target that takes pending members back. */
export function PeoplePanel({ dragging, onClose, ...common }: Props) {
  const { t } = useTranslation('teamBoard');
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [input]);
  // `data` stays the last answer while the next one is on its way: typing in the search never blanks the list.
  const query = useAzurePeopleListQuery(args(q));

  const drop: DropData = { kind: 'panel' };
  const { setNodeRef, isOver } = useDroppable({ id: 'panel', data: drop });
  const takes = dragging !== null && planDrop(dragging, drop) !== null;

  return (
    <aside
      ref={setNodeRef}
      aria-label={t('panel.label')}
      className={cn(
        'flex w-full flex-col gap-3 rounded-xl border bg-background p-3 transition-colors duration-(--motion-fast) lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:w-80 lg:shrink-0',
        takes && 'border-dashed border-primary/60',
        takes && isOver && 'border-solid border-primary bg-primary-subtle',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold">{t('panel.title')}</h2>
          <p className="text-xs text-muted-foreground">{takes ? t('panel.drop_hint') : t('panel.hint')}</p>
        </div>
        <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={onClose} aria-label={t('panel.close')}>
          <XIcon />
        </Button>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="team-board-search" className="sr-only">
          {t('panel.search')}
        </Label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input id="team-board-search" type="search" autoComplete="off" className="pl-9" placeholder={t('panel.search')} value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!query.data && query.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : !query.data ? (
          <StateMessage
            layout="row"
            role="alert"
            title={t('panel.load_failed')}
            action={
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
                {t('panel.retry')}
              </Button>
            }
          />
        ) : query.data.items.length === 0 ? (
          <StateMessage
            layout="row"
            icon={<UsersRoundIcon aria-hidden />}
            title={q === '' ? t('panel.empty_title') : t('panel.nothing_found')}
            description={q === '' ? t('panel.empty_description') : undefined}
            action={
              q === '' ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/users">{t('panel.empty_action')}</Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className={cn('flex flex-col gap-2 transition-opacity duration-(--motion-fast)', query.isFetching && 'opacity-60')} aria-busy={query.isFetching ? true : undefined}>
            <Cards items={query.data.items} {...common} />
            {query.data.nextCursor === null ? null : <NextPage q={q} cursor={query.data.nextCursor} {...common} />}
          </ul>
        )}
      </div>
    </aside>
  );
}
