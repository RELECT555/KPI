import type { ReactNode } from 'react';

/**
 * A bar pinned to the bottom of the content column (beside the sidebar, not under it). The spacer keeps
 * the last lines of the page from hiding behind it. Use for the one action that finishes the screen.
 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <>
      <div aria-hidden className="h-12" />
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 md:left-(--sidebar-w)">
        <div className="pointer-events-auto mx-auto max-w-page px-4 pb-4 md:px-8">
          <div className="rounded-xl shadow-lg">{children}</div>
        </div>
      </div>
    </>
  );
}
