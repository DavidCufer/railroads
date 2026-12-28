/**
 * Drawing tunnels (Phase 114): the stone portal with its dark mouth (lit from the upper left, like the map), and the clip
 * that hides whatever part of a train is under the hill.
 */
import type { TrackEdge } from "../sim/track/types";
import { TILE_SIZE, type Camera } from "./camera";

/** A portal whose mouth line is at (x, y), in pixels of `ctx`. `inward` is the direction into the hill, `size` one tile. */
export function drawPortal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  inward: number,
  size: number,
  double: boolean,
): void {
  const wide = size * (double ? 0.92 : 0.68);
  const deep = size * 0.34;
  const mouth = size * (double ? 0.62 : 0.4);
  const cos = Math.cos(inward);
  const sin = Math.sin(inward);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(inward);
  // the shadow falls to the lower right whichever way the portal faces
  const drop = size * 0.08;
  ctx.fillStyle = "rgba(25, 18, 10, 0.42)";
  ctx.fillRect(drop * (cos + sin), -wide / 2 + drop * (cos - sin), deep, wide);

  // wing walls, opening towards the approach
  ctx.lineCap = "round";
  ctx.strokeStyle = "#6f6455";
  ctx.lineWidth = Math.max(1, size * 0.1);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(size * 0.02, (side * wide) / 2);
    ctx.lineTo(-size * 0.2, side * (wide / 2 + size * 0.08));
  }
  ctx.stroke();

  ctx.fillStyle = "#c2b59a";
  ctx.fillRect(0, -wide / 2, deep, wide);
  // lit and shaded faces: each side by how much it faces the upper left
  const edge = (nx: number, ny: number, x0: number, y0: number, x1: number, y1: number): void => {
    const lit = -(nx * cos - ny * sin) - (nx * sin + ny * cos);
    ctx.strokeStyle = lit > 0 ? "#efe6cc" : "#57493a";
    ctx.lineWidth = Math.max(0.8, size * 0.05);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  edge(-1, 0, 0, -wide / 2, 0, wide / 2);
  edge(1, 0, deep, -wide / 2, deep, wide / 2);
  edge(0, -1, 0, -wide / 2, deep, -wide / 2);
  edge(0, 1, 0, wide / 2, deep, wide / 2);

  ctx.fillStyle = "#17120e";
  ctx.beginPath();
  ctx.moveTo(0, -mouth / 2);
  ctx.ellipse(0, 0, deep * 0.72, mouth / 2, 0, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#7d6f5c";
  ctx.lineWidth = Math.max(0.8, size * 0.05);
  ctx.beginPath();
  ctx.ellipse(0, 0, deep * 0.82, mouth / 2 + size * 0.03, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.restore();
}

/** Half width (tiles) of what the hill hides along a bore: both lanes and the vehicles on them. */
const HIDE_HALF = 0.46;
/** Past an inner end the hidden strip runs on this far, to cover the bends between two edges. */
const HIDE_JOIN = 0.5;

interface Strip {
  ax: number;
  ay: number;
  ux: number;
  uy: number;
  from: number;
  to: number;
}

function strip(edge: TrackEdge, mapWidth: number): Strip {
  const ax = (edge.a % mapWidth) + 0.5;
  const ay = Math.floor(edge.a / mapWidth) + 0.5;
  const dx = (edge.b % mapWidth) + 0.5 - ax;
  const dy = Math.floor(edge.b / mapWidth) + 0.5 - ay;
  const len = Math.hypot(dx, dy);
  return {
    ax,
    ay,
    ux: dx / len,
    uy: dy / len,
    from: edge.tunnel?.inA ? -HIDE_JOIN : 0,
    to: len + (edge.tunnel?.inB ? HIDE_JOIN : 0),
  };
}

/** The tunnel edges within `reach` tiles of tile-space point (x, y). */
export function tunnelsNear(
  tunnels: readonly TrackEdge[],
  mapWidth: number,
  x: number,
  y: number,
  reach: number,
): TrackEdge[] {
  return tunnels.filter(
    (e) =>
      Math.abs((e.a % mapWidth) + 0.5 - x) < reach &&
      Math.abs(Math.floor(e.a / mapWidth) + 0.5 - y) < reach,
  );
}

/** Whether tile-space point (x, y) is under the hill. */
export function isUnder(
  tunnels: readonly TrackEdge[],
  mapWidth: number,
  x: number,
  y: number,
): boolean {
  return tunnels.some((e) => {
    const s = strip(e, mapWidth);
    const along = (x - s.ax) * s.ux + (y - s.ay) * s.uy;
    const across = (y - s.ay) * s.ux - (x - s.ax) * s.uy;
    return along > s.from + 1e-6 && along <= s.to && Math.abs(across) < HIDE_HALF;
  });
}

/** Clips `ctx` to everywhere but the bores of `tunnels` (call between save and restore). */
export function clipOutTunnels(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  mapWidth: number,
  tunnels: readonly TrackEdge[],
): void {
  for (const edge of tunnels) {
    const s = strip(edge, mapWidth);
    ctx.beginPath();
    ctx.rect(-viewportW, -viewportH, viewportW * 3, viewportH * 3);
    (
      [
        [s.from, -HIDE_HALF],
        [s.to, -HIDE_HALF],
        [s.to, HIDE_HALF],
        [s.from, HIDE_HALF],
      ] as const
    ).forEach(([along, across], i) => {
      const p = camera.worldToScreen(
        (s.ax + s.ux * along - s.uy * across) * TILE_SIZE,
        (s.ay + s.uy * along + s.ux * across) * TILE_SIZE,
        viewportW,
        viewportH,
      );
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    // one bore per clip: with even-odd a second, overlapping one would cancel the first
    ctx.clip("evenodd");
  }
}
