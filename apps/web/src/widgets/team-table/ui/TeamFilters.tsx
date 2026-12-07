import { ChevronDown, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  countByStatus,
  type StatusFilter,
  type TeamFilters as Filters,
  type TeamMember,
} from '@/entities/team-member';
import { cn, hoverMotion } from '@/shared/lib';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Input,
} from '@/shared/ui';

const STATUSES: readonly StatusFilter[] = ['all', 'draft', 'submitted', 'reviewed'];

interface Props {
  members: readonly TeamMember[];
  filters: Filters;
  jobTitles: ReadonlyArray<{ id: string; name: string }>;
  onChange: (next: Partial<Filters>) => void;
}

/**
 * Status, name search and job title. The URL owns the values (`status`, `q`, `jobTitle`), so a filtered list is a link.
 * Status reads as the same underlined tabs as the directories; search and job title sit at the other end of the line.
 */
export function TeamFilters({ members, filters, jobTitles, onChange }: Props) {
  const { t } = useTranslation('team');
  const counts = countByStatus(members);
  const currentTitle = jobTitles.find((j) => j.id === filters.jobTitle)?.name;

  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b">
      <div role="group" aria-label={t('filters.status')} className="flex max-w-full gap-1 overflow-x-auto">
        {STATUSES.map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={filters.status === status}
            onClick={() => onChange({ status })}
            className={cn(
              // The underline is a pseudo-element inside the button: a border pushed over the toolbar's line (-mb-px)
              // would overflow the scrolling group by 1px and draw a scrollbar.
              'group relative inline-flex items-center gap-2 px-3 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none',
              'after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:opacity-0',
              hoverMotion,
              'hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
              'aria-pressed:text-foreground aria-pressed:after:opacity-100',
            )}
          >
            {t(`filters.${status}`)}
            <span className="min-w-5 rounded-full bg-surface-hover px-1.5 text-center text-xs leading-5 tabular-nums group-aria-pressed:bg-primary-subtle group-aria-pressed:text-primary-hover">
              {counts[status]}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 pb-2">
        <div className="relative min-w-52 flex-1 sm:w-64 sm:flex-none">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            aria-label={t('filters.search')}
            placeholder={t('filters.search_placeholder')}
            className="pl-9"
            value={filters.q}
            onChange={(event) => onChange({ q: event.target.value })}
          />
        </div>

        {jobTitles.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                {currentTitle ?? t('filters.all_job_titles')}
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={filters.jobTitle} onValueChange={(jobTitle) => onChange({ jobTitle })}>
                <DropdownMenuRadioItem value="">{t('filters.all_job_titles')}</DropdownMenuRadioItem>
                {jobTitles.map((j) => (
                  <DropdownMenuRadioItem key={j.id} value={j.id}>
                    {j.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </div>
  );
}
