import type { ReactNode } from 'react';
import { Toaster, TooltipProvider } from '@/shared/ui';

/** App-wide UI context: one tooltip delay for the whole app, one toast region. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={300}>
      {children}
      <Toaster />
    </TooltipProvider>
  );
}
