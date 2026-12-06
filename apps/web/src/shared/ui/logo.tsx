import { useId } from 'react';
import { cn } from '@/shared/lib/cn';

// Geometry of the mark, in a 64 x 64 box: a chevron A and an orbit ring that
// weaves around its legs. The back half of the ring passes behind the legs
// and the front half in front of them; the masks cut a clear gap where one
// crosses the other, so the weave reads at any size. The same geometry is
// baked into apps/web/public/favicon.svg — change both together.
const LEGS = 'M12 55L32 9L52 55';
const RING_BACK = 'M4.5 41A27.5 7.8 0 0 1 59.5 41';
const RING_FRONT = 'M4.5 41A27.5 7.8 0 0 0 59.5 41';
const TILT = 'rotate(-10 32 41)';
const LEG_WIDTH = 6.8;
const RING_WIDTH = 3.4;
const GAP = 2.4;
const AREA = { maskUnits: 'userSpaceOnUse', x: -20, y: -20, width: 104, height: 104 } as const;

/**
 * The Astra mark, drawn in `currentColor`. In the interface it is ink
 * (`text-foreground`), never the accent: the accent already means the main
 * action, selection and an AI proposal. It is also not the ✦ sign, which
 * belongs to AI proposals (04-visual-system.md §1). Decorative: pair it with
 * the name or give the surrounding control a label.
 */
export function LogoMark({ className }: { className?: string }) {
  // useId() yields ":r1:"; colons are legal in an id but awkward in url(#…).
  const id = useId().replace(/:/g, '');
  const behindLegs = `${id}-behind`;
  const gapAroundRing = `${id}-gap`;

  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false" className={cn('size-6 shrink-0', className)}>
      <defs>
        <mask id={behindLegs} {...AREA}>
          <rect x={-20} y={-20} width={104} height={104} fill="white" />
          <path d={LEGS} stroke="black" strokeWidth={LEG_WIDTH + 2 * GAP} strokeLinecap="round" strokeLinejoin="round" />
        </mask>
        <mask id={gapAroundRing} {...AREA}>
          <rect x={-20} y={-20} width={104} height={104} fill="white" />
          <path d={RING_FRONT} transform={TILT} stroke="black" strokeWidth={RING_WIDTH + 2 * GAP} />
        </mask>
      </defs>
      <g mask={`url(#${behindLegs})`}>
        <path d={RING_BACK} transform={TILT} stroke="currentColor" strokeWidth={RING_WIDTH} strokeLinecap="round" />
      </g>
      <path
        d={LEGS}
        stroke="currentColor"
        strokeWidth={LEG_WIDTH}
        strokeLinecap="round"
        strokeLinejoin="round"
        mask={`url(#${gapAroundRing})`}
      />
      <path d={RING_FRONT} transform={TILT} stroke="currentColor" strokeWidth={RING_WIDTH} strokeLinecap="round" />
    </svg>
  );
}

/** The mark and the name, set in Golos Text. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground', className)}>
      <LogoMark />
      Astra
    </span>
  );
}
