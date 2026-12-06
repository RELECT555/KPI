import { Languages, LogOut, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { initials, useMe, useSignOut } from '@/entities/account';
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

/** Profile, interface language and sign-out: the one place of the shell that is about the person. */
export function UserMenu() {
  const { t, i18n } = useTranslation('nav');
  const { data: me, isLoading } = useMe();
  const signOut = useSignOut();
  const otherLanguage = i18n.resolvedLanguage === 'ru' ? 'en' : 'ru';

  if (isLoading) return <Skeleton className="size-9 rounded-full" />;
  if (!me) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('user_menu')}
        className="rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Avatar className="size-9">
          <AvatarFallback>{initials(me.displayName)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col font-normal">
          <span className="truncate text-sm font-medium">{me.displayName}</span>
          <span className="truncate text-xs text-muted-foreground">{me.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profile">
            <UserRound aria-hidden />
            {t('profile')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void i18n.changeLanguage(otherLanguage)}>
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
