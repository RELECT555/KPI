import type { ReactNode } from 'react';
import { arriveMotion, cn } from '@/shared/lib';

interface Props {
  icon?: ReactNode;
  /** Built-in decorative artwork for common page states. */
  artwork?: 'connection-error' | 'empty-data' | 'no-results' | 'empty-team' | 'waiting';
  /** Image URL of a decorative illustration, shown in place of the icon. For empty states. */
  illustration?: string;
  title: string;
  description?: string;
  /** One action at most: a retry, a way out. */
  action?: ReactNode;
  className?: string;
  /** `row` for an empty section inside a page: compact, on the section's left edge. */
  layout?: 'center' | 'row';
  /** `alert` for errors, so assistive tech announces them. */
  role?: 'status' | 'alert';
}

/**
 * The words of an empty, error or limited state (docs/product/03-interface.md
 * §9): a sentence that says what happened and, when possible, what to do.
 * No card around it — a frame around a sentence is decoration
 * (04-visual-system.md §5).
 */
const artworkUrls = {
  'connection-error': new URL('./assets/connection-error.png', import.meta.url).href,
  'empty-data': new URL('./assets/empty-data.png', import.meta.url).href,
  'no-results': new URL('./assets/no-results.png', import.meta.url).href,
  'empty-team': new URL('./assets/empty-team.png', import.meta.url).href,
  waiting: new URL('./assets/waiting.png', import.meta.url).href,
};

export function StateMessage({ icon, illustration, artwork, title, description, action, className, layout = 'center', role = 'status' }: Props) {
  const row = layout === 'row';
  const image = illustration ?? (artwork ? artworkUrls[artwork] : undefined);
  return (
    <div
      role={role}
      className={cn(
        'flex items-center',
        arriveMotion,
        row ? 'gap-4 py-4 text-left' : 'flex-col gap-3 px-6 py-12 text-center',
        className,
      )}
    >
      {image ? (
        // A fixed box: nothing below it moves when the image arrives.
        <img
          src={image}
          alt=""
          className={cn('max-w-full shrink-0 object-contain select-none', row ? 'h-20 w-28' : 'h-40 w-52')}
          draggable={false}
        />
      ) : icon ? (
        <div className="text-muted-foreground [&_svg]:size-6">{icon}</div>
      ) : null}
      <div className="flex max-w-sm min-w-0 flex-col gap-1">
        <p className="text-base font-semibold">{title}</p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
