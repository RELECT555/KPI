import { cn } from '@/shared/lib';

/** The project's colour as a small dot; decorative, the name always sits beside it. */
export function ProjectDot({ color, className }: { color?: string | undefined; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-2.5 shrink-0 rounded-full bg-muted-foreground', className)}
      // The colour is data from the server (a palette it owns), not a design token.
      style={color ? { backgroundColor: color } : undefined}
    />
  );
}
