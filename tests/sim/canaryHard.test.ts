/**
 * Phase 96 (owner's OK, 2026-12-23): Hard is harder than Normal in 1870, on two real maps over five years, for the player that builds second
 * lines (tools/bench/canary.ts with a region). It replaces the 1870 per-dollar check on one small random map in `canary.test.ts`, where the
 * bot's choice of first line decided the result. Four games in parallel child processes, in their own file so that they run beside
 * the other tests. Net worth after five years per dollar of start cash, recorded 2026-12-23 (seed 1):
 *   Central Europe  normal 2.98  hard 1.96
 *   Great Britain   normal 2.70  hard 1.92
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import type { CanaryResult } from "../../tools/bench/canary";

const run = promisify(execFile);

async function play(region: string, difficulty: "normal" | "hard"): Promise<CanaryResult> {
  const { stdout } = await run(
    "npx",
    ["tsx", "tools/bench/canary.ts", "1870", difficulty, region],
    {
      cwd: process.cwd(),
      maxBuffer: 1 << 24,
    },
  );
  const line = stdout.split("\n").find((l) => l.startsWith("CANARY "));
  if (!line) throw new Error(`canary ${region} ${difficulty}: no result line`);
  return JSON.parse(line.slice(7)) as CanaryResult;
}

it(
  "1870: Hard is harder than Normal on real maps: less net worth, also per dollar of start cash",
  { timeout: 900_000 },
  async () => {
    const regions = ["central-eu", "gb"];
    const results = await Promise.all(regions.flatMap((r) => [play(r, "normal"), play(r, "hard")]));
    regions.forEach((region, i) => {
      const normal = results[2 * i]!;
      const hard = results[2 * i + 1]!;
      expect(hard.netWorth, `${region}: net worth`).toBeLessThan(normal.netWorth);
      expect(hard.netWorth / hard.startCash, `${region}: per dollar`).toBeLessThan(
        normal.netWorth / normal.startCash,
      );
    });
  },
);
