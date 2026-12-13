import { ChevronsUpDown, Languages, LogOut, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { initials, useMe, useSignOut } from '@/entities/account';
import { cn, hoverMotion, sidebarLabelMotion } from '@/shared/lib';
import {
  Avatar,
  AvatarFallback,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from '@/shared/ui';

interface Props {
  /** In the rail only the avatar is visible; the name fades out with the rest of the labels. */
  collapsed?: boolean;
  /** The sidebar opens it to the right; the mobile sheet, upwards. */
  side?: 'right' | 'top';
}

/**
 * Profile, interface language and sign-out, at the foot of the side navigation: the one place of the
 * shell that is about the person. The avatar sits on the same axis as the icons above it.
 */
export function UserMenu({ collapsed = false, side = 'right' }: Props) {
  const { t, i18n } = useTranslation('nav');
  const { data: me, isLoading } = useMe();
  const signOut = useSignOut();
  const otherLanguage = i18n.resolvedLanguage === 'ru' ? 'en' : 'ru';

  if (isLoading) return <Skeleton className="h-11 w-full" />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={
          me ? `${t('user_menu')}: ${me.displayName}` : t('user_menu')
        }
        className={cn(
          'flex w-full items-center gap-3 rounded-md p-[5px] text-left outline-none',
          hoverMotion,
          'hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=open]:bg-accent',
        )}
      >
        <Avatar className="size-8">
          <AvatarFallback>
            {me ? (
              initials(me.displayName)
            ) : (
              <UserRound aria-hidden className="size-4" />
            )}
          </AvatarFallback>
        </Avatar>
        <span
          className={cn(
            'flex min-w-0 flex-col',
            sidebarLabelMotion,
            collapsed && 'opacity-0',
          )}
        >
          <span className="truncate text-sm font-medium">
            {me?.displayName ?? t('profile')}
          </span>
          {me ? (
            <span className="truncate text-xs text-muted-foreground">
              {me.jobTitle?.name ?? me.department?.name ?? me.email}
            </span>
          ) : null}
        </span>
        <ChevronsUpDown
          aria-hidden
          className={cn(
            'ml-auto size-4 shrink-0 text-muted-foreground',
            sidebarLabelMotion,
            collapsed && 'opacity-0',
          )}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align="end"
        sideOffset={8}
        className="w-64"
      >
        {me ? (
          <>
            <DropdownMenuLabel className="flex flex-col font-normal">
              <span className="truncate text-sm font-medium">
                {me.displayName}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {me.email}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserRound aria-hidden />
            {t('profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => void i18n.changeLanguage(otherLanguage)}
        >
          <Languages aria-hidden />
          {t('language')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden />
          {t('sign_out')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
