/** Geometry helpers that keep the overlay on a display. Used by the main process. */

export type OverlayArea = { x: number; y: number; width: number; height: number };
export type OverlaySize = { width: number; height: number };
export type OverlayPoint = { x: number; y: number };

/** Keeps a panel of size inside the work area; a panel larger than the area pins to its top-left. */
export function clampToWorkArea(
  position: OverlayPoint,
  size: OverlaySize,
  area: OverlayArea,
): OverlayPoint {
  const x = Math.max(area.x, Math.min(position.x, area.x + area.width - size.width));
  const y = Math.max(area.y, Math.min(position.y, area.y + area.height - size.height));
  return { x: Math.round(x), y: Math.round(y) };
}

/** Top of the display, centred, the first place the overlay appears on that display. */
export function defaultOverlayPosition(size: OverlaySize, area: OverlayArea): OverlayPoint {
  const position = {
    x: area.x + (area.width - size.width) / 2,
    y: area.y + Math.min(24, Math.max(0, area.height - size.height)),
  };
  return clampToWorkArea(position, size, area);
}
