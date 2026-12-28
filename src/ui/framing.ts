/** Where to put the camera so that some places show in the part of the screen that nothing covers. */

export interface Point {
  x: number;
  y: number;
}

/** Screen px of the free part. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Framing {
  /** World px at the middle of the screen. */
  x: number;
  y: number;
  zoom: number;
}

export function inArea(p: Point, area: Area): boolean {
  return p.x >= area.left && p.x <= area.right && p.y >= area.top && p.y <= area.bottom;
}

/** The closest view (up to `maxZoom`) with all `points` (world px) in `area`; null if `minZoom` is not far enough. */
export function frameInto(
  points: readonly Point[],
  view: { w: number; h: number },
  area: Area,
  minZoom: number,
  maxZoom: number,
): Framing | null {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const zoom = Math.min(
    maxZoom,
    (area.right - area.left) / Math.max(1, x1 - x0),
    (area.bottom - area.top) / Math.max(1, y1 - y0),
  );
  if (points.length === 0 || zoom < minZoom) return null;
  return {
    x: (x0 + x1) / 2 - ((area.left + area.right) / 2 - view.w / 2) / zoom,
    y: (y0 + y1) / 2 - ((area.top + area.bottom) / 2 - view.h / 2) / zoom,
    zoom,
  };
}

/** `frameInto` for the first point and as many of the others, nearest first, as fit with it. */
export function frameNearest(
  points: readonly Point[],
  view: { w: number; h: number },
  area: Area,
  minZoom: number,
  maxZoom: number,
): Framing | null {
  const [first, ...rest] = points;
  if (!first) return null;
  rest.sort(
    (a, b) => Math.hypot(a.x - first.x, a.y - first.y) - Math.hypot(b.x - first.x, b.y - first.y),
  );
  for (let n = rest.length; n > 0; n--) {
    const fit = frameInto([first, ...rest.slice(0, n)], view, area, minZoom, maxZoom);
    if (fit) return fit;
  }
  return null;
}
