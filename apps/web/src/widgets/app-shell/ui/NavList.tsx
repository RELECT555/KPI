import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from 'react-router-dom';
import { can, useAccessMe } from '@/entities/permission';
import { cn, hoverMotion, sidebarLabelMotion } from '@/shared/lib';
import { Skeleton, Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';
import { NAV_ITEMS, type NavItem } from '../model/nav-items';

interface Props {
  onNavigate?: () => void;
  /** A rail of icons: the label fades out, moves into a tooltip, and stays the accessible name of the link. */
  collapsed?: boolean;
}

/**
 * The side navigation. Items the viewer cannot use are not rendered at all (FE-INV-5).
 * The markup of a link is the same collapsed or not, so the icons stay where they are while the column
 * resizes and nothing remounts (focus survives the toggle).
 */
export function NavList({ onNavigate, collapsed = false }: Props) {
  const { t } = useTranslation('nav');
  const { data, isLoading } = useAccessMe();
  const headingId = useId();

  const visible = NAV_ITEMS.filter((item) => can(data?.actions, item.action));
  const main = visible.filter((item) => item.group === undefined);
  const admin = visible.filter((item) => item.group === 'admin');

  const renderItem = ({ to, label, icon: Icon, end }: NavItem) => (
    <Tooltip key={to}>
      <TooltipTrigger asChild>
        <NavLink
          to={to}
          end={end}
          onClick={onNavigate}
          className={cn(
            'relative flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground outline-none',
            hoverMotion,
            'hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            'aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-hover',
            // Icons are quiet until the row is hovered; the current one takes the accent.
            '[&_svg]:size-[18px] [&_svg]:shrink-0 [&_svg]:text-muted-foreground [&_svg]:transition-colors [&_svg]:duration-(--motion-fast)',
            'hover:[&_svg]:text-foreground aria-[current=page]:[&_svg]:text-primary',
            // The mark of the current screen: a slim bar on the sidebar's own edge (the aside pads rows by 12px),
            // so it sits at the same place expanded, as a rail, and in the phone sheet. Grows by `scale` only.
            'before:absolute before:top-1/2 before:-left-3 before:h-5 before:w-[3px] before:-translate-y-1/2 before:scale-y-0 before:rounded-r-full before:bg-primary before:transition-transform before:duration-(--motion-base) before:ease-panel aria-[current=page]:before:scale-y-100',
          )}
        >
          <Icon aria-hidden strokeWidth={1.75} />
          <span className={cn(sidebarLabelMotion, collapsed && 'opacity-0')}>{t(label)}</span>
        </NavLink>
      </TooltipTrigger>
      {collapsed ? <TooltipContent side="right">{t(label)}</TooltipContent> : null}
    </Tooltip>
  );

  return (
    <nav aria-label={t('main')} className="flex flex-col gap-1">
      {isLoading ? (
        <div className="flex flex-col gap-1" role="status" aria-label={t('common:state.loading')}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : null}
      {main.map(renderItem)}
      {admin.length > 0 ? (
        <div
          role="group"
          aria-labelledby={headingId}
          // The hairline sets the group apart; equal air (12px) above and below it, so the heading does not float.
          className="mt-2 flex flex-col gap-1 border-t pt-3"
        >
          <p
            id={headingId}
            className={cn('px-3 pb-1 text-xs font-medium text-muted-foreground', sidebarLabelMotion, collapsed && 'opacity-0')}
          >
            {t('admin_group')}
          </p>
          {admin.map(renderItem)}
        </div>
      ) : null}
    </nav>
  );
}
