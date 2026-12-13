import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { cn, hoverMotion } from '@/shared/lib';
import { Button, Skeleton, StateMessage } from '@/shared/ui';

/** A text link to the full screen of a section. */
export function SectionLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className={cn(
        'w-fit rounded-sm text-sm font-medium text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        hoverMotion,
      )}
    >
      {children}
    </Link>
  );
}

/** A share of 0–100 as a thin bar. Decorative: the number always stands next to it as text. */
export function Bar({ value, className }: { value: number; className?: string }) {
  const share = Math.min(Math.max(value, 0), 100) / 100;
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-border">
      <span className={cn('block h-full origin-left bg-indicator', className)} style={{ transform: `scaleX(${share})` }} />
    </span>
  );
}

export function SectionSkeleton() {
  const { t } = useTranslation();
  return (
    <div role="status" aria-label={t('state.loading')} className="flex flex-col gap-8">
      <Skeleton className="h-[74px] rounded-xl" />
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

export function SectionError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <StateMessage
      role="alert"
      artwork="connection-error"
      title={t('state.load_failed')}
      description={t('state.load_failed_hint')}
      action={
        <Button variant="outline" onClick={onRetry}>
          {t('actions.retry')}
        </Button>
      }
    />
  );
}
