/** Pennants over the places a scenario is about (Phase 93), at every zoom, so the player sees where to build. */
import { Camera, TILE_SIZE } from "./camera";
import { GHOST_CASING_COLOR, GOAL_FLAG_COLOR } from "./palette";

/** Tall enough for the pennant to stand clear above the town's name (Phase 111). */
const POLE = 58;
const FLAG_W = 20;
const FLAG_H = 14;

export function drawGoalMarkers(
  ctx: CanvasRenderingContext2D,
  camera: Camera,
  viewportW: number,
  viewportH: number,
  targets: ReadonlyArray<{ x: number; y: number }>,
  color: string = GOAL_FLAG_COLOR,
): void {
  if (targets.length === 0) return;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const t of targets) {
    const s = camera.worldToScreen(
      (t.x + 0.5) * TILE_SIZE,
      (t.y + 0.5) * TILE_SIZE,
      viewportW,
      viewportH,
    );
    if (s.x < -FLAG_W || s.y < 0 || s.x > viewportW + FLAG_W || s.y > viewportH + POLE) continue;
    const top = s.y - POLE;
    const pole = (): void => {
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x, top);
      ctx.stroke();
    };
    ctx.strokeStyle = GHOST_CASING_COLOR;
    ctx.lineWidth = 5;
    pole();
    ctx.beginPath();
    ctx.moveTo(s.x, top);
    ctx.lineTo(s.x + FLAG_W, top + FLAG_H / 2);
    ctx.lineTo(s.x, top + FLAG_H);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    pole();
    ctx.beginPath();
    ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = GHOST_CASING_COLOR;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}
