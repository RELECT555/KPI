import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { Can, useAccessMe } from '@/entities/permission';
import { cn, hoverMotion } from '@/shared/lib';
import { Skeleton } from '@/shared/ui';
import { NAV_ITEMS } from '../model/nav-items';

/** The side navigation. Items the viewer cannot use are not rendered at all (FE-INV-5). */
export function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation('nav');
  const { isLoading } = useAccessMe();

  return (
    <nav aria-label={t('main')} className="flex flex-col gap-1">
      {isLoading ? (
        <div className="flex flex-col gap-1" role="status" aria-label={t('common:state.loading')}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : null}
      {NAV_ITEMS.map(({ to, label, icon: Icon, end, action }) => (
        <Can key={to} action={action}>
          <NavLink
            to={to}
            end={end}
            onClick={onNavigate}
            className={cn(
              'flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground outline-none',
              hoverMotion,
              'hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              'aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-hover',
              '[&_svg]:size-[18px] [&_svg]:shrink-0',
            )}
          >
            <Icon aria-hidden strokeWidth={1.75} />
            {t(label)}
          </NavLink>
        </Can>
      ))}
    </nav>
  );
}
