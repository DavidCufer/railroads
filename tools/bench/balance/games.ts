/** Phase 98/109: playing the balance games in parallel processes, and telling which stored games still hold. Used by run.ts and calibrate.ts. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { buildSync } from "esbuild";
import { REGION_GOALS } from "../../../src/data/goals";
import { REGION_BALANCE, randomBalance, regionRate } from "../../../src/data/mapRates";
import { jobId, type Job, type LineJob, type LineRow, type RealMap, type Row } from "./targets";

/** What belongs to one map only: it is in the map's own stamp, so a new or recalibrated map costs only its own games. */
const PER_MAP = [
  "src/data/mapBalance.json",
  "src/data/goals.ts",
  "src/sim/regions/index.ts",
  "src/sim/regions/types.ts",
];
/** Fingerprint of every file that can change a result: the game (without its looks) and the players. */
export function fingerprint(): string {
  const files = [
    ...["src/sim", "src/data", "tools/bench/strategist", "tools/bench/difficulty"].flatMap((d) =>
      readdirSync(d, { recursive: true }).map((f) => `${d}/${String(f)}`),
    ),
    "tools/bench/strongBot.ts",
    "tools/bench/paybackEstimate.ts",
    "tools/bench/layUp.ts",
    "tools/bench/fixBridges.ts",
    "tools/bench/chain.ts",
    "tools/bench/balance/one.ts",
    "tools/bench/balance/firstLines.ts",
  ]
    .filter((f) => /\.(ts|json)$/.test(f))
    .filter((f) => !f.startsWith("src/data/regions/") && !PER_MAP.includes(f))
    .sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update(readFileSync(f));
  return hash.digest("hex").slice(0, 12);
}
const short = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 10);
/** Fingerprint of a real map as committed. */
export const mapFingerprint = (region: RealMap): string =>
  short(readFileSync(`src/data/regions/${region}.json`, "utf8"));
/** Fingerprint of all that is one map's own: the map, its rates and, for the games that are about them, its goals. (Reaching a goal also earns a
 * land grant, which the ten-year games hardly ever see.) A game at a given rate depends on the map alone. */
export function stampOf(j: {
  kind: AnyJob["kind"];
  map: Job["map"];
  start: number;
  difficulty?: Job["difficulty"];
  rate?: number;
}): string {
  const goalsToo = j.kind === "goal";
  if (j.map === "random") {
    const { row } = randomBalance(j.start);
    return j.rate ? "" : short(JSON.stringify(goalsToo ? row : row.travel));
  }
  const { goals } = REGION_BALANCE[j.map];
  // which goals, without their measured amounts, which are in `goals`
  const kinds = JSON.stringify(REGION_GOALS[j.map], (key, value: unknown) =>
    key === "amount" ? undefined : value,
  );
  const own = [
    j.rate ?? regionRate(j.map, j.difficulty ?? "normal"),
    ...(goalsToo ? [goals, kinds] : []),
  ];
  return short(mapFingerprint(j.map) + JSON.stringify(own));
}

export type AnyJob = Job | LineJob;
export type AnyRow = Row | LineRow;
export const idOf = (j: AnyJob): string => (j.kind === "line" ? j.id : jobId(j));
export function readRows(file: string): AnyRow[] {
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((l) => l.trim()).map((l) => JSON.parse(l) as AnyRow);
}

const exec = promisify(execFile);
/** The game and player as one plain file: a third faster than loading the sources through tsx. Built again when calibrate.ts has written new
 * rates, which are part of it. */
const bundles = new Map<string, string>();
function bundle(name: string): string {
  const key = name + readFileSync("src/data/mapBalance.json", "utf8");
  let out = bundles.get(key);
  if (!out) {
    out = join(mkdtempSync(join(tmpdir(), "balance-")), `${name}.mjs`);
    buildSync({
      entryPoints: [`tools/bench/balance/${name}.ts`],
      outfile: out,
      bundle: true,
      platform: "node",
      format: "esm",
      logLevel: "error",
    });
    bundles.set(key, out);
  }
  return out;
}
/** Plays one game in a process of its own and returns its row as JSON. */
export async function play(j: AnyJob, code: string): Promise<string> {
  const args =
    j.kind === "line"
      ? [
          bundle("firstLines"),
          ...[j.map, j.start, j.seed, j.id, code, stampOf(j), j.rate ?? ""].map(String),
        ]
      : [bundle("one"), JSON.stringify(j), code, stampOf(j)];
  const { stdout } = await exec(process.execPath, args, {
    maxBuffer: 1 << 26,
  });
  const line = stdout.split("\n").find((l) => l.startsWith("ROW "));
  if (!line) throw new Error("no ROW line");
  const { rateLevel } = JSON.parse(line.slice(4)) as Partial<Row>;
  if (j.map !== "random" && rateLevel !== undefined) {
    const meant = j.rate ?? regionRate(j.map, j.kind === "line" ? "normal" : j.difficulty);
    if (rateLevel !== meant) throw new Error(`played at x${rateLevel}, not at x${meant}`);
  }
  return line.slice(4);
}
/** Plays `jobs`, `parallel` at a time, and adds each row to `file` as it comes; returns the rows and how many games failed. */
export async function playAll(
  jobs: readonly AnyJob[],
  { file, code, parallel }: { file: string; code: string; parallel: number },
): Promise<{ rows: AnyRow[]; failed: number }> {
  const rows: AnyRow[] = [];
  let next = 0;
  let failed = 0;
  const worker = async (): Promise<void> => {
    for (let j = jobs[next++]; j; j = jobs[next++]) {
      try {
        const line = await play(j, code);
        appendFileSync(file, line + "\n");
        rows.push(JSON.parse(line) as AnyRow);
        console.log(`${rows.length}/${jobs.length} ${idOf(j)}`);
      } catch (e) {
        failed++;
        console.log(`FAILED ${idOf(j)}: ${String(e).slice(0, 400)}`);
      }
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return { rows, failed };
}
