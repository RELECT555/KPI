import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { arriveMotion } from '@/shared/lib/motion';

type Tone = 'info' | 'warning' | 'danger';

// Colour never stands alone: the title says it in words (docs/product/02-visual-system.md §1).
// The tones are the semantic tokens at low opacity over the page: no one-off colours.
const TONES: Record<Tone, string> = {
  info: 'border-primary/30 bg-primary-subtle',
  warning: 'border-warning/40 bg-warning/10',
  danger: 'border-destructive/40 bg-destructive/10',
};

interface Props {
  tone?: Tone;
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  /** Buttons that resolve the situation, below the text on the right: works in a narrow panel too. */
  actions?: ReactNode;
  /** `alert` interrupts assistive tech (a conflict that blocks work); `status` is polite. */
  role?: 'status' | 'alert';
  className?: string;
}

/**
 * A message that sits in the page, in place: a version conflict, "the quarter is
 * published". Not a toast: it must stay until the person acts.
 */
export function Banner({ tone = 'info', icon, title, children, actions, role = 'status', className }: Props) {
  return (
    <div role={role} className={cn('flex flex-col gap-3 rounded-lg border p-3 text-sm', arriveMotion, TONES[tone], className)}>
      <div className="flex items-start gap-3">
        {icon ? <div className="mt-0.5 shrink-0 [&_svg]:size-[18px]">{icon}</div> : null}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="font-medium">{title}</p>
          {children ? <div className="text-muted-foreground">{children}</div> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap justify-end gap-2">{actions}</div> : null}
    </div>
  );
}
