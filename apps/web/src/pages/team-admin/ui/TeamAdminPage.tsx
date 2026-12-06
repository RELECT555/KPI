import { useState } from 'react';
import { UserPlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';
import { Can } from '@/entities/permission';
import { AzurePeoplePicker } from '@/widgets/azure-people-picker';
import { TeamMembers } from '@/widgets/team-members';

/** `/admin/team` — the people of the team and their invitations. Thin: the heading, the picker window and the table. */
export function TeamAdminPage() {
  const { t } = useTranslation('teamAdmin');
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="text-2xl font-semibold">{t('page.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('page.description')}</p>
        </div>
        <Can action="team.member.add">
          <Button size="lg" onClick={() => setPicking(true)}>
            <UserPlusIcon />
            {t('page.add')}
          </Button>
          <AzurePeoplePicker open={picking} onOpenChange={setPicking} />
        </Can>
      </header>
      <TeamMembers />
    </div>
  );
}
