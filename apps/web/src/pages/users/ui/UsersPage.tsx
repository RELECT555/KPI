import { useTranslation } from 'react-i18next';
import { SyncAzurePeopleDialog } from '@/features/sync-azure-people';
import { AzurePeopleList } from '@/widgets/azure-people-list';

/** `/admin/users` — the people read from Azure DevOps. Thin: the heading, the sync window and the widget. */
export function UsersPage() {
  const { t } = useTranslation('users');
  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex max-w-xl flex-col gap-1">
          <h1 className="text-2xl leading-8 font-semibold tracking-tight">{t('page.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('page.description')}</p>
        </div>
        <SyncAzurePeopleDialog />
      </header>
      <AzurePeopleList />
    </div>
  );
}
