import * as React from 'react';
import { cn } from '@/shared/lib/cn';

// shadcn `textarea`, same edge and focus rules as `input`. It grows with its
// text (`field-sizing-content`); a browser without it keeps `rows` and scrolls.
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-9 w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-base text-foreground transition-[color,box-shadow] duration-(--motion-fast) outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring',
        'aria-invalid:animate-shake aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
