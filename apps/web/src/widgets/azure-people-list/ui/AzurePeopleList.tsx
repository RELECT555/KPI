import { useEffect, useRef, useState } from 'react';
import { SearchIcon, UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { Avatar, AvatarFallback, AvatarImage, Button, Input, Label, Skeleton, StateMessage } from '@/shared/ui';
import { useAzurePeopleListQuery } from '@/entities/azure-person';
import { initialsOf } from '@/entities/team-member';

// The most the server gives in one page: the list is long, and fewer requests is the point.
const PAGE_SIZE = 100;
const SEARCH_DELAY_MS = 300;
/** The next page is asked for a little before its sentinel is on screen, so the end of the list never shows. */
const PREFETCH_MARGIN = '600px';
/** One grid for the heading and every row, so the columns line up; stacked below the container width. */
const COLUMNS = '@3xl:grid-cols-[minmax(14rem,2fr)_minmax(0,3fr)]';

type Person = { id: string; name: string; email: string; avatar: string | null };
type NextPage = { q: string; cursor: string };

const args = (q: string, cursor?: string) => ({ q: q === '' ? undefined : q, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });

function PersonRows({ items }: { items: Person[] }) {
  return (
    <>
      {items.map((person) => (
        <li key={person.id} className={cn('grid gap-x-4 gap-y-0.5 px-4 py-3 @3xl:items-center', COLUMNS)}>
          <span className="flex min-w-0 items-center gap-3">
            <Avatar>
              {/* The picture kept from the last sync; the name is next to it, so it is decoration. The initials stay until it has loaded and when there is none. */}
              {person.avatar ? <AvatarImage src={person.avatar} alt="" /> : null}
              <AvatarFallback>{initialsOf(person.name)}</AvatarFallback>
            </Avatar>
            <span className="truncate text-sm font-medium">{person.name}</span>
          </span>
          <span className="truncate pl-11 text-sm text-muted-foreground @3xl:pl-0">{person.email}</span>
        </li>
      ))}
    </>
  );
}

/**
 * The next page of the list: asked for on its own when the end comes near, or by the button where the
 * browser cannot tell (and for keyboards). Then its rows and the next sentinel follow.
 */
function NextPageRows({ q, cursor }: NextPage) {
  const { t } = useTranslation('users');
  const [requested, setRequested] = useState(false);
  const sentinel = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const element = sentinel.current;
    if (requested || !element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setRequested(true), {
      rootMargin: PREFETCH_MARGIN,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [requested]);

  return requested ? (
    <LoadedPageRows q={q} cursor={cursor} />
  ) : (
    <li ref={sentinel} className="flex justify-center px-4 py-3">
      <Button size="sm" variant="outline" onClick={() => setRequested(true)}>
        {t('list.more')}
      </Button>
    </li>
  );
}

/** A page after the first: its own cached query, so a sync reads every opened page again. */
function LoadedPageRows({ q, cursor }: NextPage) {
  const { t } = useTranslation('users');
  const query = useAzurePeopleListQuery(args(q, cursor));
  if (query.isLoading) {
    return (
      <li aria-busy="true" className="px-4 py-3">
        <Skeleton className="h-8 w-full" />
      </li>
    );
  }
  if (!query.data) {
    return (
      <li className="flex justify-center px-4 py-3">
        <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
          {t('list.retry')}
        </Button>
      </li>
    );
  }
  return (
    <>
      <PersonRows items={query.data.items} />
      {query.data.nextCursor === null ? null : <NextPageRows q={q} cursor={query.data.nextCursor} />}
    </>
  );
}

/** The people saved from Azure DevOps and not yet in a team: search by name or e-mail, pages follow the scroll. */
export function AzurePeopleList() {
  const { t } = useTranslation('users');
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [input]);
  // `data` is the last answer while the next one is on its way: typing in the search never blanks the list.
  const query = useAzurePeopleListQuery(args(q));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex max-w-sm flex-col gap-1.5">
        <Label htmlFor="azure-people-search">{t('list.search_label')}</Label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            id="azure-people-search"
            type="search"
            autoComplete="off"
            className="h-10 pl-9"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
        </div>
      </div>
      {!query.data && query.isLoading ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : !query.data ? (
        <StateMessage
          layout="row"
          role="alert"
          title={t('list.load_failed')}
          action={
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              {t('list.retry')}
            </Button>
          }
        />
      ) : query.data.items.length === 0 ? (
        <StateMessage
          layout="row"
          icon={<UsersRoundIcon aria-hidden />}
          title={q === '' ? t('list.empty_title') : t('list.nothing_found_title')}
          description={q === '' ? t('list.empty_description') : t('list.nothing_found_description')}
        />
      ) : (
        <div className="@container" aria-busy={query.isFetching ? true : undefined}>
          <div aria-hidden className={cn('hidden gap-4 px-4 pb-2 text-xs font-medium text-muted-foreground @3xl:grid', COLUMNS)}>
            <span>{t('list.columns.name')}</span>
            <span>{t('list.columns.email')}</span>
          </div>
          <ul
            className={cn('divide-y rounded-xl border bg-background transition-opacity duration-(--motion-fast)', query.isFetching && 'opacity-60')}
            aria-label={t('list.label')}
          >
            <PersonRows items={query.data.items} />
            {query.data.nextCursor === null ? null : <NextPageRows q={q} cursor={query.data.nextCursor} />}
          </ul>
        </div>
      )}
    </div>
  );
}
