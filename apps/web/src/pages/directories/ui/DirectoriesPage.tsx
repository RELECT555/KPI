import { useTranslation } from 'react-i18next';
import { DirectoriesAdmin } from '@/widgets/directories-admin';

/** `/admin/directories` — the department's directories. Thin: a heading and the widget. */
export function DirectoriesPage() {
  const { t } = useTranslation('directories');
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('page.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('page.description')}</p>
      </header>
      <DirectoriesAdmin />
    </div>
  );
}
