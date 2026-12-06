import * as React from 'react';
import { cn } from '@/shared/lib/cn';

// shadcn `skeleton`: `bg-accent` → `bg-border`. `--surface-hover` is almost the
// colour of the canvas, so a skeleton on it would be invisible.
// `animate-pulse` → a soft highlight sweeping across (transform only, so no
// repaint). Under reduced motion the sweep stops and the block stays flat.
function Skeleton({ className, children, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        'relative overflow-hidden rounded-md bg-border before:absolute before:inset-0 before:animate-shimmer before:bg-linear-to-r before:from-transparent before:via-background/60 before:to-transparent',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export { Skeleton };
