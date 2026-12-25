import { describe, expect, it } from "vitest";
import { freeSignPlace } from "../../src/render/stations";

const sign = (x: number, y: number) => ({ x0: x, y0: y, x1: x + 100, y1: y + 18 });

describe("station signs (Phase 110)", () => {
  it("stay where they belong when nothing is in the way", () => {
    expect(freeSignPlace(sign(0, 0), [sign(200, 0), sign(0, 40)])).toEqual(sign(0, 0));
  });
  it("move down until they can be read", () => {
    const taken = [sign(0, 0)];
    const second = freeSignPlace(sign(30, 4), taken);
    expect(second).not.toBeNull();
    expect(second!.y0).toBeGreaterThanOrEqual(18);
    taken.push(second!);
    const third = freeSignPlace(sign(10, 2), taken);
    expect(third!.y0).toBeGreaterThanOrEqual(second!.y1);
    expect(third!.x0).toBe(10); // still under its own station
  });
  it("are left out when there is no room near the station", () => {
    const taken = [0, 1, 2, 3, 4].map((i) => sign(0, i * 19));
    expect(freeSignPlace(sign(20, 0), taken)).toBeNull();
  });
});
