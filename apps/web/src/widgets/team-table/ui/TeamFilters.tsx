import { ChevronDown, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  countByStatus,
  type StatusFilter,
  type TeamFilters as Filters,
  type TeamMember,
} from '@/entities/team-member';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  Input,
  Toggle,
} from '@/shared/ui';

const STATUSES: readonly StatusFilter[] = ['all', 'draft', 'submitted', 'reviewed'];

interface Props {
  members: readonly TeamMember[];
  filters: Filters;
  jobTitles: ReadonlyArray<{ id: string; name: string }>;
  onChange: (next: Partial<Filters>) => void;
}

/** Status, name search and job title. The URL owns the values (`status`, `q`, `jobTitle`), so a filtered list is a link. */
export function TeamFilters({ members, filters, jobTitles, onChange }: Props) {
  const { t } = useTranslation('team');
  const counts = countByStatus(members);
  const currentTitle = jobTitles.find((j) => j.id === filters.jobTitle)?.name;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div role="group" aria-label={t('filters.status')} className="flex flex-wrap gap-1">
        {STATUSES.map((status) => (
          <Toggle
            key={status}
            size="sm"
            variant="outline"
            pressed={filters.status === status}
            onPressedChange={() => onChange({ status })}
          >
            {t(`filters.${status}`)}
            <span className="text-muted-foreground tabular-nums">{counts[status]}</span>
          </Toggle>
        ))}
      </div>

      <div className="relative w-full sm:w-64">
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
          <DropdownMenuContent align="start">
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
  );
}
