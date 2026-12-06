import { useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { API_MOCK } from '@/shared/config';
import { LineSpiral, Logo } from '@/shared/ui';
import { LoginForm, type DemoAccount } from '@/features/auth-login';

/** Dev mock only (`npm run dev:mock`): the accounts of src/shared/api/mock/fixtures.ts. */
const DEMO_EMAILS = {
  manager: 'manager@kpi.local',
  employee: 'employee@kpi.local',
  admin: 'admin@kpi.local',
} as const;

/**
 * `/login`, public. The page only composes: layout, heading, the feature.
 * The left half is decorative (a shader in the project's tokens, hidden below
 * `lg`); the background can be stopped, and reduced motion stops it anyway.
 */
export function LoginPage() {
  const { t } = useTranslation('auth');
  const [params] = useSearchParams();
  const [paused, setPaused] = useState(false);

  const demoAccounts: DemoAccount[] | undefined = API_MOCK
    ? (Object.keys(DEMO_EMAILS) as Array<keyof typeof DEMO_EMAILS>).map((key) => ({
        label: t(`mock.${key}`),
        email: DEMO_EMAILS[key],
      }))
    : undefined;

  return (
    <div className="grid min-h-dvh bg-canvas text-foreground lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-foreground text-primary-foreground lg:flex lg:flex-col lg:justify-between lg:p-10">
        <LineSpiral paused={paused} className="absolute inset-0" />
        <header className="relative">
          <Logo className="text-primary-foreground" />
        </header>
        <div className="relative max-w-md">
          <p className="text-[32px] leading-[1.2] font-semibold tracking-[-0.03em]">{t('aside_title')}</p>
          <p className="mt-3 text-sm text-primary-foreground/70">{t('aside_text')}</p>
        </div>
        <button
          type="button"
          aria-pressed={paused}
          aria-label={paused ? t('play_background') : t('pause_background')}
          onClick={() => setPaused((p) => !p)}
          className="absolute right-6 bottom-6 grid size-9 place-items-center rounded-md bg-primary-foreground/10 text-primary-foreground backdrop-blur-sm transition-colors duration-[80ms] outline-none hover:bg-primary-foreground/20 focus-visible:ring-2 focus-visible:ring-primary-foreground"
        >
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
      </aside>

      <div className="relative flex items-center justify-center overflow-hidden px-4 py-20">
        <header className="absolute top-6 left-4 sm:left-6 lg:hidden">
          <Logo />
        </header>
        <main className="w-full max-w-sm">
          <h1 className="text-[40px] leading-[1.15] font-bold tracking-[-0.035em]">{t('title')}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{t('subtitle')}</p>
          <div className="mt-8">
            <LoginForm
              accountDisabled={params.get('reason') === 'disabled'}
              {...(demoAccounts ? { demoAccounts } : {})}
            />
          </div>
          <p className="mt-8 text-xs text-muted-foreground">{t('no_account')}</p>
        </main>
      </div>
    </div>
  );
}
