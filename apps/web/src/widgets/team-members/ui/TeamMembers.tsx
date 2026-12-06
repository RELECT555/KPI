import { UsersRoundIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { Avatar, AvatarFallback, Button, Skeleton, StateMessage } from '@/shared/ui';
import { useMe } from '@/entities/account';
import { useJobTitlesListQuery } from '@/entities/directory';
import { useInvitesListQuery } from '@/entities/invite';
import { Can } from '@/entities/permission';
import { initialsOf, useUsersListQuery } from '@/entities/team-member';
import { IssueInviteButton, RevokeInviteButton } from '@/features/manage-invites';
import { RemoveTeamMemberButton } from '@/features/remove-team-member';

const COLUMNS = '@3xl:grid-cols-[minmax(12rem,2fr)_minmax(0,1.5fr)_8rem_minmax(0,auto)]';

/**
 * The people of the viewer's team: name, job title, whether they have signed in yet, and what can be
 * done with them. «Ожидает» is a member who has not accepted an invitation; a link is made again at any time.
 */
export function TeamMembers() {
  const { t } = useTranslation('teamAdmin');
  const me = useMe();
  // An administrator outside any department has no department to ask invitations for (the server answers 422).
  const departmentId = me.data?.departmentId ?? undefined;
  const invitesAvailable = me.data !== undefined && (!me.data.isAdmin || departmentId !== undefined);
  const users = useUsersListQuery({});
  const titles = useJobTitlesListQuery({}, { skip: me.data === undefined || (me.data.isAdmin && departmentId === undefined) });
  const invites = useInvitesListQuery(departmentId ? { departmentId } : {}, { skip: !invitesAvailable });

  if (users.isLoading || me.isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }
  if (!users.data) {
    return (
      <StateMessage
        layout="row"
        role="alert"
        title={t('members.load_failed')}
        action={
          <Button size="sm" variant="outline" onClick={() => void users.refetch()}>
            {t('members.retry')}
          </Button>
        }
      />
    );
  }

  const titleName = new Map((titles.data ?? []).map((title) => [title.id, title.name]));
  const inviteOf = new Map((invites.data ?? []).map((invite) => [invite.userId, invite.id]));
  const members = users.data.filter((user) => user.status !== 'deactivated' && user.id !== me.data?.id);

  if (members.length === 0) {
    return (
      <StateMessage
        layout="row"
        icon={<UsersRoundIcon aria-hidden />}
        title={t('members.empty_title')}
        description={t('members.empty_description')}
      />
    );
  }

  return (
    <div className="@container">
      <div aria-hidden className={cn('hidden gap-4 px-4 pb-2 text-xs font-medium text-muted-foreground @3xl:grid', COLUMNS)}>
        <span>{t('members.columns.name')}</span>
        <span>{t('members.columns.job_title')}</span>
        <span>{t('members.columns.status')}</span>
        <span>{t('members.columns.actions')}</span>
      </div>
      <ul className="divide-y rounded-xl border bg-background" aria-label={t('members.label')}>
        {members.map((user) => {
          const pending = user.status === 'pending';
          const inviteId = inviteOf.get(user.id);
          return (
            <li key={user.id} className={cn('grid gap-x-4 gap-y-2 px-4 py-3 @3xl:items-center', COLUMNS)}>
              <span className="flex min-w-0 items-center gap-3">
                <Avatar>
                  <AvatarFallback>{initialsOf(user.displayName)}</AvatarFallback>
                </Avatar>
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{user.displayName}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
              </span>
              <span className="truncate text-sm text-muted-foreground">
                {(user.jobTitleId && titleName.get(user.jobTitleId)) || t('members.no_job_title')}
              </span>
              <span>
                <span
                  className={cn(
                    'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap',
                    pending ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success',
                  )}
                >
                  {pending ? t('members.status.pending') : t('members.status.active')}
                </span>
              </span>
              <Can action="team.member.add">
                <span className="flex flex-wrap items-center gap-1">
                  {pending ? <IssueInviteButton userId={user.id} /> : null}
                  {pending && inviteId ? <RevokeInviteButton inviteId={inviteId} /> : null}
                  <RemoveTeamMemberButton userId={user.id} />
                </span>
              </Can>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
