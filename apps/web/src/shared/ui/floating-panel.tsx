import * as React from 'react';
import { cn } from '@/shared/lib/cn';

// Astra's own: the base of every panel over the canvas — top bar, tool bar,
// context panel, zoom, history, AI proposal (docs/product/04-visual-system.md
// §3, §5). It sits 12px (`space-3`) from the screen edge. A panel with a frame
// around a frame is a reason to reject the layout: nest content, not panels.

function FloatingPanel({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="floating-panel"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-2xl border bg-background p-1 text-foreground shadow-float',
        className,
      )}
      {...props}
    />
  );
}

function FloatingPanelSeparator({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="floating-panel-separator"
      role="separator"
      aria-orientation="vertical"
      className={cn('mx-1 my-1.5 w-px self-stretch bg-border', className)}
      {...props}
    />
  );
}

export { FloatingPanel, FloatingPanelSeparator };
