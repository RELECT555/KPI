import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Button, Logo, Sheet, SheetContent, SheetTrigger } from '@/shared/ui';
import { NavList } from './NavList';
import { UserMenu } from './UserMenu';

/**
 * The frame of every signed-in screen: side navigation (a sheet below `md`),
 * a top bar with the user menu, and the page. On every route change focus moves
 * to the page, so keyboard and screen-reader users start at its top, not in the
 * navigation they just used.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation('nav');
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const first = useRef(true);

  useEffect(() => {
    setMenuOpen(false);
    if (first.current) {
      first.current = false;
      return;
    }
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-canvas text-foreground md:grid md:grid-cols-[15rem_1fr]">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-float focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('skip')}
      </a>

      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r bg-background px-3 py-4 md:flex">
        <Link to="/" className="rounded-md px-3 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <Logo />
        </Link>
        <NavList />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex h-14 items-center justify-between gap-3 px-4 md:justify-end md:px-6 lg:px-10">
          <div className="flex items-center gap-2 md:hidden">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label={t('open_menu')}>
                  <Menu aria-hidden />
                </Button>
              </SheetTrigger>
              <SheetContent title={t('main')} className="gap-6 px-3 py-4">
                <div className="px-3">
                  <Logo />
                </div>
                <NavList onNavigate={() => setMenuOpen(false)} />
              </SheetContent>
            </Sheet>
            <Logo />
          </div>
          <UserMenu />
        </header>

        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className="mx-auto w-full max-w-page flex-1 px-4 pt-2 pb-12 outline-none md:px-6 lg:px-10"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
