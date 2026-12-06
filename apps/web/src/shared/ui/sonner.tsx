import type { CSSProperties } from 'react';
import { Toaster as Sonner } from 'sonner';
import type { ToasterProps } from 'sonner';

// shadcn `sonner` without next-themes: the app is light only until M4, and
// the toast surface is taken from our tokens. Saving state on the canvas is
// shown as text in the top bar, not as toasts.
function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border)',
          '--border-radius': 'var(--radius)',
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: 'font-sans shadow-float',
          description: 'text-muted-foreground',
          error: '[&_[data-icon]]:text-destructive',
          success: '[&_[data-icon]]:text-success',
        },
      }}
      {...props}
    />
  );
}

export { Toaster };
