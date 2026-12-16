import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/cn';

/*
 * One look for every table and list with captions (docs/product/02-visual-system.md §1, `--surface-head`):
 * the caption row is a tinted band, small caps in the muted colour, never the colour of the page or the rows.
 * Two forms of the same band: a div grid over a list of links (`TableHeadBand`) and a real <table> (`Table*`).
 */

const headText = 'text-xs font-medium tracking-wide text-muted-foreground uppercase';

/** Caption band over a list that is not a <table> (rows are links). Decorative: the rows carry their own labels. */
export function TableHeadBand({ className, ...props }: ComponentProps<'div'>) {
  return <div aria-hidden="true" className={cn('border-b bg-surface-head px-4 py-2.5', headText, className)} {...props} />;
}

/** A <table> that scrolls sideways instead of breaking the layout on a narrow screen. */
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full text-sm', className)} {...props} />
    </div>
  );
}

export function TableHeadRow({ className, ...props }: ComponentProps<'tr'>) {
  return <tr className={cn('bg-surface-head', headText, className)} {...props} />;
}

/** Column header. The first and last cell round the band's ends. */
export function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return <th scope="col" className={cn('px-3 py-2 text-left font-medium first:rounded-l-md last:rounded-r-md', className)} {...props} />;
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('px-3 py-2', className)} {...props} />;
}
