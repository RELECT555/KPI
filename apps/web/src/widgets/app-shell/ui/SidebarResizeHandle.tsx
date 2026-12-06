import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/lib';
import { SIDEBAR_MAX, SIDEBAR_MIN } from '../model/useSidebarWidth';

const STEP = 16;

type Props = {
  width: number;
  onPreview: (width: number) => void;
  onCommit: (width: number) => void;
  onReset: () => void;
  onDraggingChange: (dragging: boolean) => void;
};

/**
 * A strip on the right edge of the sidebar that shows itself on hover or focus and resizes the column:
 * drag with the pointer, arrows with the keyboard (Home/End jump to the limits), double click resets.
 */
export function SidebarResizeHandle({ width, onPreview, onCommit, onReset, onDraggingChange }: Props) {
  const { t } = useTranslation('nav');
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  const widthAt = (event: PointerEvent) => {
    const start = drag.current;
    return start ? start.startWidth + event.clientX - start.startX : width;
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { startX: event.clientX, startWidth: width };
    onDraggingChange(true);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onPreview(widthAt(event));
  };

  const finish = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    onCommit(widthAt(event));
    drag.current = null;
    onDraggingChange(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = {
      ArrowLeft: width - STEP,
      ArrowRight: width + STEP,
      Home: SIDEBAR_MIN,
      End: SIDEBAR_MAX,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onCommit(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('resize_menu')}
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={cn(
        'group absolute inset-y-0 right-0 z-10 w-2 cursor-col-resize touch-none outline-none',
        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 right-0 w-0.5 bg-primary opacity-0 transition-opacity duration-(--motion-base) group-hover:opacity-60 group-focus-visible:opacity-60 group-active:opacity-100"
      />
    </div>
  );
}
