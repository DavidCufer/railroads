import { describe, expect, it } from "vitest";
import {
  addFloatingLabel,
  MAX_ON_SCREEN,
  placeLabels,
  stackRanks,
  type FloatingLabel,
} from "../../src/render/deliveryLabels";

const fmt = (n: number): string => `$${n}`;
const dl = (n: number): string => `${n} deliveries`;
const label = (tile: number, startMs: number, revenue = 100): FloatingLabel => ({
  stationTile: tile,
  text: `+$${revenue}`,
  color: "#ffffff",
  startMs,
  revenue,
  deliveries: 1,
});

describe("delivery label stacking", () => {
  it("ranks newest first (0 = bottom) per station, independently", () => {
    const a = label(1, 0);
    const b = label(1, 300);
    const c = label(2, 100);
    const ranks = stackRanks([a, b, c], 500);
    expect(ranks.get(b)).toBe(0);
    expect(ranks.get(a)).toBe(1);
    expect(ranks.get(c)).toBe(0);
  });

  it("merges a burst into the newest label once three are live", () => {
    const labels: FloatingLabel[] = [];
    for (let i = 0; i < 6; i++) addFloatingLabel(labels, label(1, i * 100), fmt, dl);
    expect(labels).toHaveLength(3);
    const newest = labels[2]!;
    expect(newest.deliveries).toBe(4);
    expect(newest.revenue).toBe(400);
    expect(newest.text).toBe("+$400 · 4 deliveries");
  });

  it("does not merge across stations, after the window, or non-revenue labels", () => {
    const labels: FloatingLabel[] = [];
    for (let i = 0; i < 3; i++) addFloatingLabel(labels, label(1, i * 100), fmt, dl);
    addFloatingLabel(labels, label(2, 250), fmt, dl);
    addFloatingLabel(labels, label(1, 5000), fmt, dl);
    addFloatingLabel(
      labels,
      { stationTile: 1, text: "Transferred", color: "#fff", startMs: 5100 },
      fmt,
      dl,
    );
    expect(labels).toHaveLength(6);
  });
});

describe("delivery labels at 4x and 8x (Phase 114)", () => {
  const view = { w: 800, h: 360 };
  const at = (tile: number): { x: number; y: number } => ({ x: tile, y: 100 });

  it("starts a new sum after 2.5 s, however steadily deliveries come in", () => {
    const labels: FloatingLabel[] = [];
    for (let i = 0; i < 20; i++) addFloatingLabel(labels, label(1, i * 500), fmt, dl, true);
    expect(labels.map((l) => l.deliveries)).toEqual([5, 5, 5, 5]);
  });

  it("keeps one label per station, merging over 2.5 s", () => {
    const labels: FloatingLabel[] = [];
    for (let i = 0; i < 5; i++) addFloatingLabel(labels, label(1, i * 500), fmt, dl, true);
    expect(labels).toHaveLength(1);
    expect(labels[0]!.text).toBe("+$500 · 5 deliveries");
    addFloatingLabel(labels, label(1, 2500), fmt, dl, true);
    expect(labels).toHaveLength(2);
    // only the newest of them is drawn
    expect(placeLabels(labels, 2600, at, view, true, fmt, dl)).toHaveLength(1);
  });

  it("caps the labels on screen, newest first, and leaves the off-screen out", () => {
    const labels = Array.from({ length: 12 }, (_, i) => label(i * 90, i));
    const placed = placeLabels(labels, 100, at, view, false, fmt, dl);
    expect(placed).toHaveLength(MAX_ON_SCREEN);
    expect(placed.every((p) => p.anchor.x <= view.w)).toBe(true);
    expect(placed[0]!.anchor.x).toBe(720);
  });

  it("adds up stations closer than 80 px, only when fast", () => {
    const labels = [label(100, 0, 100), label(150, 10, 40)];
    const fast = placeLabels(labels, 100, at, view, true, fmt, dl);
    expect(fast.map((p) => p.text)).toEqual(["+$140 · 2 deliveries"]);
    expect(placeLabels(labels, 100, at, view, false, fmt, dl)).toHaveLength(2);
  });
});
