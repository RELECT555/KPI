import { UserX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMe, type UserMe } from '@/entities/account';
import { cn } from '@/shared/lib';
import { Button, Skeleton, StateMessage } from '@/shared/ui';
import { IdentityHeader } from './IdentityHeader';
import { LanguageSwitch } from './LanguageSwitch';
import { PersonalData } from './PersonalData';
import { QuarterCard } from './QuarterCard';

/** `/profile`: who the signed-in person is, where they stand in the quarter, and the interface language. Available to everyone. */
export function ProfilePage() {
  const { t } = useTranslation('profile');
  const { data: me, isLoading, isError, refetch } = useMe();

  return (
    <div className="flex max-w-5xl flex-col gap-6 pb-10">
      <h1 className="text-[28px] leading-[34px] font-semibold tracking-tight">
        {t('title')}
      </h1>

      {isLoading ? (
        // The same two rows as the page, so nothing jumps when the data arrives.
        <div
          role="status"
          aria-label={t('common:state.loading')}
          className="flex flex-col gap-8"
        >
          <div className="flex items-center justify-between gap-6">
            <div className="flex items-center gap-5">
              <Skeleton className="size-20 shrink-0 rounded-full" />
              <div className="flex flex-col gap-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-5 w-28" />
              </div>
            </div>
            <Skeleton className="hidden h-8 w-56 sm:block" />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-56 rounded-xl" />
          </div>
        </div>
      ) : isError || !me ? (
        <StateMessage
          role="alert"
          icon={<UserX aria-hidden />}
          title={t('common:state.load_failed')}
          description={t('common:state.load_failed_hint')}
          action={
            <Button variant="outline" onClick={() => void refetch()}>
              {t('common:actions.retry')}
            </Button>
          }
        />
      ) : (
        <Profile me={me} />
      )}
    </div>
  );
}

/**
 * Two rows. The person on the left and the one setting on the right edge; under them two cards of one height, the
 * data and the quarter. The reading order is the visual order at every width, so nothing is moved with `order`.
 */
function Profile({ me }: { me: UserMe }) {
  // An administrator outside a department has no quarter: only the directories and this page are theirs.
  const hasQuarter = me.department !== null;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-6 rounded-2xl border bg-background p-6 shadow-sm sm:p-8">
        <IdentityHeader me={me} />
        <LanguageSwitch />
      </div>
      <div
        className={cn(
          'grid gap-5',
          hasQuarter ? 'lg:grid-cols-2' : 'max-w-2xl',
        )}
      >
        <PersonalData me={me} />
        {hasQuarter ? <QuarterCard period={me.currentPeriod} /> : null}
      </div>
    </div>
  );
}
