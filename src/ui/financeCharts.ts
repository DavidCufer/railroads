/** Phase 114: money over time as a small SVG line chart. Inline SVG, so a live refresh can tell whether it changed.
 * Every line is named in the legend and drawn with its own dash, so colour never carries the meaning alone; touching
 * the chart reads out that column's figures. */
import { formatMoney } from "./format";
import { h } from "./h";

export interface Line {
  name: string;
  /** CSS class of the stroke (theme.css). */
  cls: string;
  values: Array<number | undefined>;
}

const W = 560;
const H = 80;
const PAD_L = 46;
const PAD_R = 8;
const NS = "http://www.w3.org/2000/svg";

function el(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** `labels` oldest first; `picked` is the column read out (the newest when undefined). */
export function lineChart(
  labels: readonly string[],
  lines: readonly Line[],
  picked: number | undefined,
  onPick: (index: number) => void,
): HTMLElement {
  const n = labels.length;
  const all = lines.flatMap((l) => l.values.filter((v): v is number => v !== undefined));
  const lo = Math.min(0, ...all);
  const hi = Math.max(1, ...all);
  const x = (i: number): number => PAD_L + (n <= 1 ? 0 : (i / (n - 1)) * (W - PAD_L - PAD_R));
  const y = (v: number): number => 8 + (1 - (v - lo) / (hi - lo)) * (H - 24);
  const svg = el("svg", {
    viewBox: `0 0 ${W} ${H}`,
    class: "fin-chart",
    role: "img",
  });
  for (const v of [...new Set([hi, 0, lo])]) {
    svg.append(
      el("line", { x1: PAD_L, x2: W - PAD_R, y1: y(v), y2: y(v), class: "fin-grid" }),
      el("text", { x: PAD_L - 4, y: y(v) + 4, "text-anchor": "end" }, formatMoney(v)),
    );
  }
  const at = Math.min(n - 1, picked ?? n - 1);
  svg.append(
    el("text", { x: PAD_L, y: H - 3 }, labels[0] ?? ""),
    el("text", { x: W - PAD_R, y: H - 3, "text-anchor": "end" }, labels[n - 1] ?? ""),
    el("line", { x1: x(at), x2: x(at), y1: 4, y2: H - 16, class: "fin-cursor" }),
  );
  for (const line of lines) {
    let d = "";
    let pen = false;
    line.values.forEach((v, i) => {
      if (v === undefined) pen = false;
      else {
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
        pen = true;
      }
    });
    svg.append(el("path", { d, class: `fin-line ${line.cls}` }));
    const v = line.values[at];
    if (v !== undefined)
      svg.append(el("circle", { cx: x(at), cy: y(v), r: 3.5, class: `fin-dot ${line.cls}` }));
  }
  const pick = (e: Event): void => {
    const box = svg.getBoundingClientRect();
    const px = (((e as PointerEvent).clientX - box.left) / box.width) * W;
    const i = Math.round(((px - PAD_L) / (W - PAD_L - PAD_R)) * (n - 1));
    onPick(Math.max(0, Math.min(n - 1, i)));
  };
  svg.addEventListener("click", pick);
  const legend = h(
    "div",
    { className: "fin-legend" },
    h("b", null, labels[at] ?? ""),
    ...lines.map((l) => {
      const key = el("svg", { viewBox: "0 0 18 6", class: "fin-key" });
      key.append(el("path", { d: "M0 3H18", class: `fin-line ${l.cls}` }));
      const v = l.values[at];
      return h("span", null, key, `${l.name} ${v === undefined ? "–" : formatMoney(v)}`);
    }),
  );
  return h("div", { className: "fin-chart-card" }, legend, svg);
}
