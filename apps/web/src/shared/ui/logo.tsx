import { cn } from '@/shared/lib/cn';

// Geometry of the mark, in a 64 x 64 box: two pulse lines out of phase with
// each other, one for the employee's self-assessment (ink) and one for the
// manager's review (accent). The same geometry is baked into
// apps/web/public/favicon.svg — change both together.
const SELF = 'M6 25H16L21 11L29 37L35 19L39 25H58';
const MANAGER = 'M6 41H18L23 27L31 53L37 35L41 41H58';
const STROKE = 4.5;

/**
 * The Pulse mark. The first line is ink (`currentColor`), the second is the
 * accent: it says "two voices, one rhythm", not "a verdict from above".
 * Decorative: pair it with the name or give the surrounding control a label.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      strokeWidth={STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('size-6 shrink-0', className)}
    >
      <path d={SELF} stroke="currentColor" />
      <path d={MANAGER} stroke="var(--primary)" />
    </svg>
  );
}

/** The mark and the name, set in the interface font. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground', className)}>
      <LogoMark />
      Pulse
    </span>
  );
}
