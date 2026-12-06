import { useTranslation } from 'react-i18next';

/** Placeholder until the first screens (docs/implementation-plan.md, phase 4). */
export function HomePage() {
  const { t } = useTranslation();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-canvas text-foreground">
      <h1 className="text-2xl font-semibold">{t('app.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('app.tagline')}</p>
      <p className="mt-6 text-sm">{t('home.status_title')}. {t('home.status_description')}</p>
    </main>
  );
}
