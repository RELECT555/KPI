import * as React from 'react';
import { cn } from '@/shared/lib/cn';

// shadcn `input`. The border is `--input` (6.0:1): `--border` (1.2:1) is too
// faint to be a control's only edge. Focus: border plus a 1px ring = 2px of
// `--ring`; invalid: `--destructive`.
//
// `soft` is the filled field of the sign-in screens: taller, tinted instead of
// white, and the white of a panel when focused. Its edge is `--input` at 70 %
// (3.2:1 on the canvas), the least a control's boundary may have (WCAG 1.4.11).
function Input({
  className,
  type,
  variant = 'default',
  ...props
}: React.ComponentProps<'input'> & { variant?: 'default' | 'soft' }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-base text-foreground transition-[color,box-shadow] duration-(--motion-fast) outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-50 md:text-sm',
        'focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring',
        'aria-invalid:animate-shake aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive',
        variant === 'soft' &&
          'h-11 border-input/70 bg-surface-hover px-3.5 transition-[color,background-color,border-color,box-shadow] hover:border-input focus-visible:bg-background',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
