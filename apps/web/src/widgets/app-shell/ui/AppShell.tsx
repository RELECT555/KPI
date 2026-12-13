import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import {
  cn,
  hoverMotion,
  sidebarLabelMotion,
  sidebarMotion,
} from '@/shared/lib';
import {
  Button,
  Logo,
  LogoMark,
  Sheet,
  SheetContent,
  SheetTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/shared/ui';
import { useSidebarCollapsed } from '../model/useSidebarCollapsed';
import { useSidebarWidth } from '../model/useSidebarWidth';
import { NavList } from './NavList';
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { UserMenu } from './UserMenu';

/**
 * The frame of every signed-in screen: side navigation (a sheet below `md`, a rail of icons when
 * collapsed) and the page. The sidebar also holds the person's menu, so there is no top bar on a wide
 * screen; the phone keeps a slim one for the menu button. On every route change focus moves to the page,
 * so keyboard and screen-reader users start at its top, not in the navigation they just used.
 *
 * Icons keep their place while the column resizes (rail 4.125rem <-> the chosen width): every row has the
 * same horizontal padding, and only the labels fade. The width is dragged on the sidebar's right edge.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation('nav');
  const { pathname } = useLocation();
  const { collapsed, toggle } = useSidebarCollapsed();
  const { width, preview, commit, reset } = useSidebarWidth();
  // While the edge is dragged the column must follow the pointer, not ease towards it.
  const [dragging, setDragging] = useState(false);
  const toggleLabel = t(collapsed ? 'expand_menu' : 'collapse_menu');
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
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
    <div
      data-app-shell
      style={
        {
          '--sidebar-w': collapsed ? '4.125rem' : `${width}px`,
        } as CSSProperties
      }
      className={cn(
        'min-h-dvh bg-canvas text-foreground md:grid md:grid-cols-[var(--sidebar-w)_1fr]',
        !dragging && sidebarMotion,
        dragging && 'cursor-col-resize select-none',
      )}
    >
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 text-sm font-medium shadow-float focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t('skip')}
      </a>

      <aside
        id="app-sidebar"
        data-collapsed={collapsed}
        className="sticky top-0 hidden h-dvh flex-col gap-3 overflow-hidden border-r bg-background px-3 pt-3 pb-4 md:flex"
      >
        <div className="border-b pb-3">
          <Link
            to="/"
            className="flex h-9 items-center gap-2 rounded-md px-[9px] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <LogoMark />
            <span
              className={cn(
                'text-lg font-semibold tracking-tight',
                sidebarLabelMotion,
                collapsed && 'opacity-0',
              )}
            >
              Pulse
            </span>
          </Link>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <NavList collapsed={collapsed} />
        </div>
        <div className="mt-auto flex shrink-0 flex-col gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                aria-label={toggleLabel}
                onClick={toggle}
                className={cn(
                  'h-10 w-full justify-start gap-3 px-3 text-muted-foreground',
                  hoverMotion,
                )}
              >
                <ToggleIcon aria-hidden strokeWidth={1.75} />
                <span
                  className={cn(sidebarLabelMotion, collapsed && 'opacity-0')}
                >
                  {t('collapse_menu')}
                </span>
              </Button>
            </TooltipTrigger>
            {collapsed ? (
              <TooltipContent side="right">{toggleLabel}</TooltipContent>
            ) : null}
          </Tooltip>
          <div className="border-t pt-2">
            <UserMenu collapsed={collapsed} />
          </div>
        </div>
        {collapsed ? null : (
          <SidebarResizeHandle
            width={width}
            onPreview={preview}
            onCommit={commit}
            onReset={reset}
            onDraggingChange={setDragging}
          />
        )}
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="flex h-14 items-center gap-2 px-4 md:hidden">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('open_menu')}>
                <Menu aria-hidden />
              </Button>
            </SheetTrigger>
            <SheetContent title={t('main')} className="gap-3 px-3 pt-3 pb-4">
              <div className="border-b pb-3">
                <Logo className="px-3" />
              </div>
              <div className="min-h-0 overflow-y-auto">
                <NavList onNavigate={() => setMenuOpen(false)} />
              </div>
              <div className="mt-auto shrink-0 border-t pt-2">
                <UserMenu side="top" />
              </div>
            </SheetContent>
          </Sheet>
          <Logo />
        </header>

        <main
          id="main"
          ref={main}
          tabIndex={-1}
          className="mx-auto w-full max-w-page flex-1 px-4 pt-2 pb-12 outline-none md:px-8 md:pt-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
