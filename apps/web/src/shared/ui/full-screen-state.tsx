import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const artwork = {
  'not-found': new URL('./assets/page-not-found.jpg', import.meta.url).href,
  'server-unavailable': new URL('./assets/server-unavailable.jpg', import.meta.url).href,
};

/** A page-level interruption. The shell stays mounted but cannot be focused behind it. */
export function FullScreenState({ kind, title, description, action, role }: {
  kind: keyof typeof artwork;
  title: string;
  description: string;
  action: ReactNode;
  role?: 'alert';
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const shell = marker.current?.closest<HTMLElement>('[data-app-shell]');
    const previousFocus = document.activeElement as HTMLElement | null;
    const wasInert = shell?.inert;
    if (shell) shell.inert = true;
    heading.current?.focus();
    return () => {
      if (shell) shell.inert = wasInert ?? false;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, []);

  return (
    <>
      <span ref={marker} hidden />
      {createPortal(
        <div role={role} className="fixed inset-0 z-[90] overflow-y-auto bg-canvas text-foreground">
          <img src={artwork[kind]} alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center]" />
          <div className="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/90 to-canvas/20 md:via-canvas/65 md:to-transparent" />
          <main className="relative flex min-h-dvh items-center px-6 py-16 sm:px-12 lg:px-[8vw]">
            <div className="max-w-md">
              <p className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground">Pulse</p>
              <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none sm:text-4xl">{title}</h1>
              <p className="mt-4 text-base leading-relaxed text-muted-foreground">{description}</p>
              <div className="mt-7">{action}</div>
            </div>
          </main>
        </div>,
        document.body,
      )}
    </>
  );
}
