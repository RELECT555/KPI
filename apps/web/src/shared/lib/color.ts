export type Rgb = readonly [number, number, number];

/**
 * Resolve a design token (`--foreground`, any CSS colour syntax the browser
 * knows, oklch included) to 0–255 RGB. For canvas and WebGL, which cannot read
 * `var()`: they take their colours from the same tokens as the rest of the UI.
 */
export function tokenRgb(host: HTMLElement, token: string): Rgb {
  const probe = document.createElement('span');
  probe.style.color = `var(${token})`;
  host.appendChild(probe);
  const value = getComputedStyle(probe).color;
  probe.remove();

  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return [0, 0, 0];
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = value;
  ctx.fillRect(0, 0, 1, 1);
  const data = ctx.getImageData(0, 0, 1, 1).data;
  return [data[0] ?? 0, data[1] ?? 0, data[2] ?? 0];
}
