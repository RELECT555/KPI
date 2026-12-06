import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib/cn';
import { drawerMotion, drawerRightMotion, sheetOverlayMotion } from '@/shared/lib/motion';

// A panel that slides over the page from the left edge, built from the same
// Radix Dialog as `dialog` (no second kit). Used where a side panel collapses on
// narrow screens (docs/product/03-interface.md §8): focus is trapped and Esc
// closes it, like any dialog. Motion: 320 ms in (panel curve), 220 ms out (accelerating curve); the
// dimmed layer moves with it (shared/lib/motion).

const Sheet = DialogPrimitive.Root;
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;

function SheetContent({
  className,
  children,
  title,
  side = 'left',
  ...props
}: Omit<React.ComponentProps<typeof DialogPrimitive.Content>, 'title'> & {
  /** Read by screen readers only. */
  title: string;
  /** The edge the panel slides from: navigation on the left, an editor on the right. */
  side?: 'left' | 'right';
}) {
  const { t } = useTranslation('common');
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cn('fixed inset-0 z-50 bg-overlay', sheetOverlayMotion)} />
      <DialogPrimitive.Content
        className={cn(
          'fixed inset-y-0 z-50 flex h-dvh w-72 max-w-[85vw] flex-col bg-background shadow-float outline-none',
          side === 'left' ? 'left-0 border-r' : 'right-0 border-l',
          side === 'left' ? drawerMotion : drawerRightMotion,
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>
        {children}
        <DialogPrimitive.Close className="absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-md transition-colors duration-(--motion-fast) outline-none hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_svg]:size-[18px]">
          <XIcon />
          <span className="sr-only">{t('actions.close')}</span>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export { Sheet, SheetClose, SheetContent, SheetTrigger };
