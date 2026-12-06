// The motion of the UI kit as class strings, so every component moves the same
// way. Durations and curves are tokens in App.css (`--motion-*`, `ease-panel`);
// this file only says which surface uses which. Transform and opacity only.
// Radix sets `data-state` / `data-side`; tailwindcss-animate does the keyframes.

const exit = 'data-[state=closed]:duration-(--motion-exit)';

/** A dimmed layer behind a dialog or sheet: fades. */
export const overlayMotion = `duration-(--motion-base) ease-panel ${exit} data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0`;

/** A centred panel (dialog): fades and grows from 95 %. */
export const dialogMotion = `duration-(--motion-base) ease-panel ${exit} data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95`;

/** A surface hung on a trigger (menu, popover, tooltip): grows from the trigger and drifts 4px away from it. */
export const popupMotion = `duration-(--motion-base) ease-panel ${exit} data-[side=bottom]:slide-in-from-top-1 data-[side=left]:slide-in-from-right-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95`;

/** A panel that travels a long way (sheet): slower in, quicker out. */
export const drawerMotion = `duration-(--motion-slow) ease-panel data-[state=closed]:duration-(--motion-base) data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left`;

/** The same panel from the right edge (an editor beside the list): in 220 ms, out 140 ms. */
export const drawerRightMotion = `duration-(--motion-slow) ease-panel data-[state=closed]:duration-(--motion-base) data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right`;

/** Content that arrives in place (an empty state, a "nothing found" line): rises 4px and fades in. */
export const arriveMotion = 'animate-in fade-in-0 slide-in-from-bottom-1 duration-(--motion-slow) ease-panel';

/** Colour change of a hoverable surface. Add `transform` to the property list where the control also presses. */
export const hoverMotion = 'transition-colors duration-(--motion-fast) ease-out';

/** A control that sinks a little while pressed (button, toggle, checkbox). */
export const pressMotion =
  'transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-fast) ease-out active:scale-(--press-scale)';
