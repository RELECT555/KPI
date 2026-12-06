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

/** The dimmed layer of a sheet: same duration and curves as the panel, so both finish together. */
export const sheetOverlayMotion = `duration-(--motion-drawer) ease-panel data-[state=closed]:duration-(--motion-drawer-exit) data-[state=closed]:ease-exit data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0`;

/** A panel that travels a long way (sheet): decelerates in over 320 ms, accelerates out over 220 ms. */
export const drawerMotion = `duration-(--motion-drawer) ease-panel data-[state=closed]:duration-(--motion-drawer-exit) data-[state=closed]:ease-exit data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left-full data-[state=open]:animate-in data-[state=open]:slide-in-from-left-full`;

/** The same panel from the right edge (an editor beside the list). */
export const drawerRightMotion = `duration-(--motion-drawer) ease-panel data-[state=closed]:duration-(--motion-drawer-exit) data-[state=closed]:ease-exit data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right-full data-[state=open]:animate-in data-[state=open]:slide-in-from-right-full`;

/** Content that arrives in place (an empty state, a "nothing found" line): rises 4px and fades in. */
export const arriveMotion = 'animate-in fade-in-0 slide-in-from-bottom-1 duration-(--motion-slow) ease-panel';

/** Colour change of a hoverable surface. Add `transform` to the property list where the control also presses. */
export const hoverMotion = 'transition-colors duration-(--motion-fast) ease-out';

/** A control that sinks a little while pressed (button, toggle, checkbox). */
export const pressMotion =
  'transition-[color,background-color,border-color,box-shadow,transform] duration-(--motion-fast) ease-out active:scale-(--press-scale)';

/**
 * The side navigation changes width: the ONE place where a size is animated (a single grid column, 220 ms,
 * docs/frontend/03-motion.md). Its icons never move: only the column grows and the labels fade.
 */
export const sidebarMotion = 'transition-[grid-template-columns] duration-(--motion-slow) ease-panel';

/** A label that fades while its sidebar collapses or opens. */
export const sidebarLabelMotion = 'whitespace-nowrap transition-opacity duration-(--motion-base) ease-panel';
