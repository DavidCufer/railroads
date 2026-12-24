import { describe, expect, it } from "vitest";
import { Camera, MIN_ZOOM, TILE_SIZE } from "../../src/render/camera";
import { ridgeHeight, ruggednessField } from "../../src/render/relief";
import { MAX_SHIFT, RiverCourses, riverPaths } from "../../src/render/riverPaths";
import {
  INDUSTRY_MARKER_FAR_RADIUS_PX,
  INDUSTRY_MARKER_RADIUS_PX,
  industryMarkerRadius,
  industryMarkerShape,
} from "../../src/render/zoomMarkers";
import { terrainId } from "../../src/sim/map/terrain";
import { createGameState } from "../../src/sim/state";

const { map } = createGameState({
  seed: 12345,
  size: "small",
  waterLevel: "normal",
  roughness: "mountainous",
  startYear: 1850,
});

describe("rivers", () => {
  const river = terrainId("river");
  const paths = riverPaths(map);

  it("cover every river tile that flows somewhere", () => {
    const covered = new Set<number>();
    for (const line of paths)
      for (const p of line) covered.add(Math.floor(p.y) * map.width + Math.floor(p.x));
    let rivers = 0;
    map.terrain.forEach((t, i) => {
      if (t !== river || (map.riverNext[i] as number) < 0) return;
      rivers++;
      expect(covered.has(i), `tile ${i}`).toBe(true);
    });
    expect(rivers).toBeGreaterThan(20);
  });

  it("stay inside their own tiles, so a bridge stands over the water", () => {
    for (const line of paths)
      for (const p of line) {
        expect(Math.abs(p.x - Math.floor(p.x) - 0.5)).toBeLessThanOrEqual(MAX_SHIFT + 1e-9);
        expect(Math.abs(p.y - Math.floor(p.y) - 0.5)).toBeLessThanOrEqual(MAX_SHIFT + 1e-9);
      }
  });

  it("know which part of a tile they run through", () => {
    const courses = new RiverCourses(map);
    const p = paths[0]![3]!;
    const [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    const near = { x0: p.x - 0.05, y0: p.y - 0.05, x1: p.x + 0.05, y1: p.y + 0.05 };
    expect(courses.touches(x, y, near, 0.05)).toBe(true);
    const dry = map.terrain.findIndex((t, i) => {
      const dx = i % map.width;
      const dy = Math.floor(i / map.width);
      if (t === river || dx < 3 || dy < 3 || dx > map.width - 4 || dy > map.height - 4)
        return false;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++)
          if (map.terrain[i + a * map.width + b] === river) return false;
      return true;
    });
    const [dx, dy] = [dry % map.width, Math.floor(dry / map.width)];
    expect(courses.touches(dx, dy, { x0: dx, y0: dy, x1: dx + 1, y1: dy + 1 }, 0.1)).toBe(false);
  });
});

describe("mountain relief", () => {
  it("rises on mountains, less on hills, and leaves the sea flat", () => {
    const field = ruggednessField(map);
    const mean = (name: "mountain" | "hills" | "plain"): number => {
      const v = [...field].filter((_, i) => map.terrain[i] === terrainId(name));
      return v.reduce((a, b) => a + b, 0) / v.length;
    };
    expect(mean("mountain")).toBeGreaterThan(mean("hills") * 1.5);
    expect(mean("hills")).toBeGreaterThan(mean("plain") * 1.5);
    field.forEach((v, i) => {
      if (map.terrain[i] === terrainId("water")) expect(v).toBe(0);
    });
  });

  it("depends only on the place, and has both valleys and crests", () => {
    const h: number[] = [];
    for (let i = 0; i < 4000; i++) h.push(ridgeHeight((i % 80) * 0.7, Math.floor(i / 80) * 0.7, 4));
    expect(Math.min(...h)).toBeLessThan(0.15);
    expect(Math.max(...h)).toBeGreaterThan(0.85);
    expect(ridgeHeight(12.3, 45.6, 4)).toBe(ridgeHeight(12.3, 45.6, 4));
  });
});

describe("zooming out", () => {
  it("shows a phone the whole width of the map, and leaves a big screen as it was", () => {
    const cam = new Camera(288, 288);
    cam.zoomAt(400, 180, 0.0001, 800, 360);
    expect(cam.zoom * 288 * TILE_SIZE).toBeCloseTo(800);
    cam.zoom = 1;
    cam.zoomAt(1300, 700, 0.0001, 2600, 1400);
    expect(cam.zoom).toBe(MIN_ZOOM);
  });

  it("shrinks the badges with the view", () => {
    expect(industryMarkerRadius(0.5)).toBe(INDUSTRY_MARKER_RADIUS_PX);
    expect(industryMarkerRadius(0.05)).toBe(INDUSTRY_MARKER_FAR_RADIUS_PX);
  });

  it("tells mines from works by the badge's shape", () => {
    expect(industryMarkerShape("coalMine")).toBe("round");
    expect(industryMarkerShape("steelMill")).toBe("square");
  });
});
