/**
 * Shaded relief for mountains and hills (Phase 102): a ridged noise height field, as rough as the terrain under it, lit from the upper left
 * like the rest of the map, with snow on the high ridges and greener valleys. Every value is a function of absolute tile coordinates, so
 * chunks and zoom levels show the same ridges. Baked into the terrain chunks. Render-only.
 */
import { terrainId } from "../sim/map/terrain";
import type { GameMap } from "../sim/map/types";
import { SNOWCAP_MIN_ELEVATION } from "./palette";

const MOUNTAIN_ID = terrainId("mountain");
const HILLS_ID = terrainId("hills");
const WATER_ID = terrainId("water");
const HILLS_RUGGEDNESS = 0.3;

const GRAD_X = new Float64Array(256);
const GRAD_Y = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  GRAD_X[i] = Math.cos((i / 256) * Math.PI * 2);
  GRAD_Y[i] = Math.sin((i / 256) * Math.PI * 2);
}

function hash8(ix: number, iy: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 8) & 255;
}

/** Gradient noise, about -0.7 to 0.7. */
export function gradientNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const h00 = hash8(ix, iy);
  const h10 = hash8(ix + 1, iy);
  const h01 = hash8(ix, iy + 1);
  const h11 = hash8(ix + 1, iy + 1);
  const n00 = (GRAD_X[h00] as number) * fx + (GRAD_Y[h00] as number) * fy;
  const n10 = (GRAD_X[h10] as number) * (fx - 1) + (GRAD_Y[h10] as number) * fy;
  const n01 = (GRAD_X[h01] as number) * fx + (GRAD_Y[h01] as number) * (fy - 1);
  const n11 = (GRAD_X[h11] as number) * (fx - 1) + (GRAD_Y[h11] as number) * (fy - 1);
  return (n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v;
}

/** Ridges at (x, y), 0 (valley floor) to about 1 (crest): sharp crests that branch into smaller ones. */
export function ridgeHeight(x: number, y: number, octaves: number): number {
  const wx = x + 1.6 * gradientNoise(x * 0.16 + 31.7, y * 0.16);
  const wy = y + 1.6 * gradientNoise(x * 0.16, y * 0.16 + 57.3);
  let freq = 0.27;
  let amp = 0.62;
  let weight = 1;
  let sum = 0;
  for (let o = 0; o < octaves; o++) {
    const n =
      1 - Math.min(1, Math.abs(gradientNoise(wx * freq + o * 13.1, wy * freq - o * 7.7)) * 2);
    const s = n * n * weight;
    sum += s * amp;
    weight = Math.min(1, 0.3 + s * 1.6);
    freq *= 2.1;
    amp *= 0.5;
  }
  return sum;
}

/** How rough the ground of each tile is (mountains 1, hills less, else 0), blurred so that ranges rise out of the plain. */
export function ruggednessField(map: GameMap): Float32Array {
  const { width: w, height: h } = map;
  let src = new Float32Array(w * h);
  for (let i = 0; i < src.length; i++) {
    const t = map.terrain[i] as number;
    if ((map.cityId[i] as number) >= 0) continue;
    src[i] = t === MOUNTAIN_ID ? 1 : t === HILLS_ID ? HILLS_RUGGEDNESS : 0;
  }
  for (const alongX of [true, false]) {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let d = -1; d <= 1; d++) {
          const nx = Math.min(w - 1, Math.max(0, alongX ? x + d : x));
          const ny = Math.min(h - 1, Math.max(0, alongX ? y : y + d));
          sum += (src[ny * w + nx] as number) * (d === 0 ? 2 : 1);
        }
        out[y * w + x] = sum / 4;
      }
    }
    src = out;
  }
  for (let i = 0; i < src.length; i++) if ((map.terrain[i] as number) === WATER_ID) src[i] = 0;
  return src;
}

function smooth(lo: number, hi: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

// The colour being mixed for one sample: module variables, since this runs tens of thousands of times per chunk.
let outR = 0;
let outG = 0;
let outB = 0;
let outA = 0;

/** Lays a colour with the given opacity over what `outR`..`outA` hold. */
function over(r: number, g: number, b: number, a: number): void {
  if (a <= 0) return;
  const under = outA * (1 - a);
  const sum = a + under;
  outR = (r * a + outR * under) / sum;
  outG = (g * a + outG * under) / sum;
  outB = (b * a + outB * under) / sum;
  outA = sum;
}

/** Height samples per tile at each baked tile size: enough for the ridges, far fewer than pixels. */
export function reliefSamples(tilePx: number): number {
  return tilePx >= 64 ? 14 : tilePx >= 32 ? 11 : tilePx >= 16 ? 8 : tilePx >= 8 ? 6 : 4;
}

/** Paints the relief of `spanX` x `spanY` tiles from (originX, originY) over their ground colours. */
export function drawRelief(
  ctx: CanvasRenderingContext2D,
  map: GameMap,
  ruggedness: Float32Array,
  originX: number,
  originY: number,
  spanX: number,
  spanY: number,
  tilePx: number,
): void {
  const { width: w, height: h } = map;
  const at = (f: ArrayLike<number>, x: number, y: number): number => {
    const cx = Math.min(w - 1.001, Math.max(0, x));
    const cy = Math.min(h - 1.001, Math.max(0, y));
    const x0 = Math.floor(cx);
    const y0 = Math.floor(cy);
    const tx = cx - x0;
    const ty = cy - y0;
    const i = y0 * w + x0;
    return (
      ((f[i] as number) * (1 - tx) + (f[i + 1] as number) * tx) * (1 - ty) +
      ((f[i + w] as number) * (1 - tx) + (f[i + w + 1] as number) * tx) * ty
    );
  };
  let rough = false;
  for (let y = Math.max(0, originY - 1); y <= Math.min(h - 1, originY + spanY) && !rough; y++)
    for (let x = Math.max(0, originX - 1); x <= Math.min(w - 1, originX + spanX) && !rough; x++)
      rough = (ruggedness[y * w + x] as number) > 0.01;

  // Plain chunks only get the slow change of tone, which needs few samples.
  const k = rough ? reliefSamples(tilePx) : 3;
  const octaves = tilePx >= 64 ? 5 : 4;
  const nx = spanX * k;
  const ny = spanY * k;
  // One more sample on each side for the slope.
  const stride = nx + 2;
  const height = new Float32Array(stride * (ny + 2));
  const env = new Float32Array(stride * (ny + 2));
  if (rough) {
    for (let j = 0; j < ny + 2; j++) {
      const y = originY + (j - 0.5) / k;
      for (let i = 0; i < stride; i++) {
        const x = originX + (i - 0.5) / k;
        const e = at(ruggedness, x - 0.5, y - 0.5);
        if (e <= 0.002) continue;
        const o = j * stride + i;
        env[o] = e;
        height[o] = e * (0.2 + ridgeHeight(x, y, octaves));
      }
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = nx;
  canvas.height = ny;
  const c = canvas.getContext("2d");
  if (!c) return;
  const img = c.createImageData(nx, ny);
  const px = img.data;
  for (let j = 0; j < ny; j++) {
    const y = originY + (j + 0.5) / k;
    for (let i = 0; i < nx; i++) {
      const x = originX + (i + 0.5) / k;
      const o = (j + 1) * stride + i + 1;
      outA = 0;
      // Slow changes of tone over all land, so wide plains and deserts are not one flat colour.
      const tone = gradientNoise(x * 0.11, y * 0.11) + 0.5 * gradientNoise(x * 0.37 + 9, y * 0.37);
      if (tone > 0) over(255, 246, 200, tone * 0.16);
      else over(28, 52, 20, -tone * 0.16);
      const e = env[o] as number;
      if (e > 0) {
        const z = height[o] as number;
        const mountain = smooth(0.34, 0.75, e);
        over(104, 120, 72, mountain * 0.55 * (1 - smooth(0.4, 0.75, z))); // grass on the valley floors
        over(158, 148, 132, mountain * 0.5 * smooth(0.6, 0.95, z)); // bare rock
        const high = at(map.elevation, x - 0.5, y - 0.5);
        const line = 1.14 - 0.23 * smooth(SNOWCAP_MIN_ELEVATION - 2, SNOWCAP_MIN_ELEVATION, high);
        const patch = 0.6 * gradientNoise(x * 0.09 + 5.3, y * 0.09);
        const snow = mountain * smooth(line + patch, line + patch + 0.24, z);
        over(240, 243, 246, snow * 0.95);
        // Ground that rises to the lower right faces the light.
        const lit =
          ((height[o + 1] as number) -
            (height[o - 1] as number) +
            (height[o + stride] as number) -
            (height[o - stride] as number)) *
          Math.SQRT1_2 *
          (k / 2);
        if (lit > 0) over(255, 250, 232, Math.min(0.42, lit * 0.42) * (1 - snow * 0.6));
        else {
          const dark = Math.min(0.6, -lit * 0.5);
          if (snow > 0.5) over(92, 112, 146, dark * 0.9);
          else over(34, 30, 34, dark);
        }
      }
      const q = (j * nx + i) * 4;
      px[q] = outR;
      px[q + 1] = outG;
      px[q + 2] = outB;
      px[q + 3] = outA * 255;
    }
  }
  // The sea keeps its own colours.
  for (let ty = 0; ty < spanY; ty++)
    for (let tx = 0; tx < spanX; tx++) {
      const mx = originX + tx;
      const my = originY + ty;
      const land =
        mx >= 0 && my >= 0 && mx < w && my < h && (map.terrain[my * w + mx] as number) !== WATER_ID;
      if (land) continue;
      for (let j = ty * k; j < (ty + 1) * k; j++)
        for (let i = tx * k; i < (tx + 1) * k; i++) px[(j * nx + i) * 4 + 3] = 0;
    }
  c.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(canvas, 0, 0, nx, ny, 0, 0, spanX * tilePx, spanY * tilePx);
  ctx.restore();
}
