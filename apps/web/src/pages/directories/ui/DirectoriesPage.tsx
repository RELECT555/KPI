import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router-dom';
import { cn, hoverMotion } from '@/shared/lib';

/** Sub-pages of the directories, in tab order. `to` is relative to `/admin/directories`. */
const TABS = [
  { to: 'scale', label: 'tabs.scale' },
  { to: 'job-titles', label: 'tabs.job_titles' },
  { to: 'projects', label: 'tabs.projects' },
] as const;

/** `/admin/directories` — a heading, the tabs between directories, and the chosen directory below. */
export function DirectoriesPage() {
  const { t } = useTranslation('directories');
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-semibold">{t('page.title')}</h1>
      </header>
      <nav aria-label={t('tabs.label')} className="flex gap-1 border-b">
        {TABS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={cn(
              '-mb-px border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted-foreground outline-none',
              hoverMotion,
              'hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              'aria-[current=page]:border-primary aria-[current=page]:text-foreground',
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
