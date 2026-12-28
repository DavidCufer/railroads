import { describe, expect, it } from "vitest";
import { frameInto, frameNearest, inArea, type Framing } from "../../src/ui/framing";

const view = { w: 800, h: 360 };
const area = { left: 200, top: 80, right: 600, bottom: 180 };
const screen = (f: Framing, p: { x: number; y: number }): { x: number; y: number } => ({
  x: (p.x - f.x) * f.zoom + view.w / 2,
  y: (p.y - f.y) * f.zoom + view.h / 2,
});

describe("framing (Phase 114)", () => {
  it("puts every point inside the free area", () => {
    const points = [
      { x: 1000, y: 1000 },
      { x: 2000, y: 1400 },
    ];
    const fit = frameInto(points, view, area, 0.1, 1)!;
    expect(fit.zoom).toBeCloseTo(0.25);
    for (const p of points) expect(inArea(screen(fit, p), area)).toBe(true);
  });

  it("gives up when the farthest zoom is not far enough", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
    ];
    expect(frameInto(points, view, area, 0.25, 1)).toBeNull();
  });

  it("drops the farthest points and keeps the first", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 10_000, y: 0 },
      { x: 500, y: 0 },
    ];
    const fit = frameNearest(points, view, area, 0.25, 1)!;
    expect(inArea(screen(fit, points[0]!), area)).toBe(true);
    expect(inArea(screen(fit, points[2]!), area)).toBe(true);
    expect(inArea(screen(fit, points[1]!), area)).toBe(false);
    expect(frameNearest(points.slice(0, 2), view, area, 0.25, 1)).toBeNull();
  });
});
