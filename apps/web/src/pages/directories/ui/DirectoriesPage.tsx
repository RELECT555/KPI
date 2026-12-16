import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router-dom';
import { cn, hoverMotion } from '@/shared/lib';

/** Sub-pages of the directories, in tab order. `to` is relative to `/admin/directories`. */
const TABS = [
  { to: 'weights', label: 'tabs.weights' },
  { to: 'job-titles', label: 'tabs.job_titles' },
  { to: 'projects', label: 'tabs.projects' },
] as const;

/**
 * `/admin/directories` — a heading, the tabs between directories, and the chosen directory below.
 * The tabs are the same kind of mark as the side navigation (the current one takes `--primary-subtle`), not a
 * hairline across the whole window: on a wide screen a rule that long only measures the empty space.
 */
export function DirectoriesPage() {
  const { t } = useTranslation('directories');
  return (
    <div className="flex w-full flex-col gap-5">
      <header>
        <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('page.title')}</h1>
      </header>
      <nav aria-label={t('tabs.label')} className="flex flex-wrap gap-1.5">
        {TABS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={cn(
              'flex h-10 items-center rounded-md px-4 text-[15px] font-medium text-muted-foreground outline-none',
              hoverMotion,
              'hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              'aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-hover',
            )}
          >
            {t(label)}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
