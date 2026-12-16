import type { ComponentProps } from 'react';
import { cn, hoverMotion } from '@/shared/lib';
import { Skeleton, TableHeadBand } from '@/shared/ui';

/**
 * The one frame of every directory: the rows, and at the foot the form that adds one. Direct children are
 * separated by a hairline, so a footer that is not rendered (no `directory.manage`) leaves no stray line behind.
 * `overflow-hidden` lets a hovered first or last row follow the corners.
 */
export function DirectoryPanel({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col divide-y overflow-hidden rounded-xl border bg-background', className)} {...props} />;
}

/**
 * A row of a directory. Neutral on hover (`--accent`); a row that holds a form — one being edited — is the canvas
 * tone instead, the same as the add form at the foot, so everything that takes input reads as one kind of surface.
 */
export function DirectoryRow({ className, ...props }: ComponentProps<'li'>) {
  return (
    <li
      className={cn(
        'flex min-h-14 items-center gap-2 px-5 py-2 text-base',
        hoverMotion,
        // Icon buttons carry their own 8px of air, so a row that ends in them trims its edge by as much: the glyphs
        // then stand in one column whether the row is shown or being edited.
        'hover:bg-accent has-[button]:pr-3 has-[form]:bg-canvas has-[form]:hover:bg-canvas',
        className,
      )}
      {...props}
    />
  );
}

/** The add form at the foot of a panel: on the canvas tone, so it is clearly the place where input goes. */
export function DirectoryFooterForm({ className, ...props }: ComponentProps<'form'>) {
  return <form noValidate className={cn('flex flex-col gap-2 bg-canvas px-5 py-4', className)} {...props} />;
}

/** Rows that stand where the list will be, so nothing jumps when it arrives. */
export function DirectoryRowsSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="flex flex-col divide-y">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-14 items-center px-5">
          <Skeleton className="h-4 w-40" />
        </div>
      ))}
    </div>
  );
}

/**
 * A weight is a share of the bonus (docs/product/01-business-logic.md §4.2), so its percent is drawn on a 0–100
 * scale. The number always stands beside it: the bar says nothing alone, which is what `--indicator` is for.
 */
export function PercentScale({ percent, className }: { percent: number; className?: string }) {
  const width = Math.min(100, Math.max(0, percent));
  return (
    <span aria-hidden="true" className={cn('hidden h-2 w-48 shrink-0 overflow-hidden rounded-full bg-border sm:block', className)}>
      {/* The width is the data itself, not a design value. */}
      <span className="block h-full rounded-full bg-indicator" style={{ width: `${width}%` }} />
    </span>
  );
}

/** Column captions above a list, so a name and a number are not guessed from their shape. Not a row: no hover. */
export function DirectoryColumns({ className, ...props }: ComponentProps<'div'>) {
  return (
    <TableHeadBand className={cn('flex min-h-10 items-center gap-2 border-b-0 px-5 py-0', className)} {...props} />
  );
}
