/**
 * Phase 98: plays every game of the balance report and writes it. Resumable: stop it and start it again, finished games are kept as long as the
 * game and player code is the same; after a change of either everything is played again.
 *   npm run balance [-- --quick] [--parallel=4]     (all maps, starts, Normal and Hard, both players; --quick: fewer seeds)
 *   --keep=<old code> --replay=<regex>: after a change that can only touch some games. Keeps the old code's rows whose id does not match (Hard or
 *     simple player only: "/hard/|/simple/"; one map: "/us-west/") and plays three of them again: if one differs by a dollar, the run stops.
 * Rows: docs/bench/balance.jsonl. Report: docs/BALANCE_REPORT.md (report.ts).
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";
import { writeReport } from "./report";
import {
  allJobs,
  jobId,
  lineJobs,
  type Job,
  type LineJob,
  type LineRow,
  type Row,
} from "./targets";

const FILE = "docs/bench/balance.jsonl";
const quick = process.argv.includes("--quick");
const parallel = Number(process.argv.find((a) => a.startsWith("--parallel="))?.slice(11) ?? 4);

/** Every file that can change a result: the game (without its looks) and the players. */
function fingerprint(): string {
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
    .sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(f).update(readFileSync(f));
  return hash.digest("hex").slice(0, 12);
}

const code = fingerprint();
const exec = promisify(execFile);
async function play(j: Job | LineJob): Promise<string> {
  const args =
    j.kind === "line"
      ? ["tools/bench/balance/firstLines.ts", ...[j.map, j.start, j.seed, j.id, code].map(String)]
      : ["tools/bench/balance/one.ts", JSON.stringify(j), code];
  const { stdout } = await exec(process.execPath, ["--import", "tsx", ...args], {
    maxBuffer: 1 << 26,
  });
  const line = stdout.split("\n").find((l) => l.startsWith("ROW "));
  if (!line) throw new Error("no ROW line");
  return line.slice(4);
}
const option = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const keepCode = option("keep");
const replay = option("replay");
if (keepCode && !replay)
  throw new Error("--keep needs --replay: which games can the change touch?");
const stored: Array<Row | LineRow> = existsSync(FILE)
  ? readFileSync(FILE, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as Row | LineRow)
  : [];
const kept = keepCode
  ? stored.filter((r) => r.code === keepCode && !new RegExp(replay!).test(r.id))
  : [];
const rows = [...stored.filter((r) => r.code === code), ...kept.map((r) => ({ ...r, code }))];
if (kept.length) {
  const games = kept.filter((r): r is Row => r.kind !== "line");
  const sample = ["goal/random/1900", "era/central-eu", "era/random/1950"].flatMap(
    (p) => games.find((r) => r.id.startsWith(p)) ?? [],
  );
  if (sample.length < 3) throw new Error("too few kept games to check: run without --keep");
  const outcome = (r: Row): string => JSON.stringify([r.profit, r.revenue, r.netWorth, r.goals]);
  await Promise.all(
    sample.map(async (old) => {
      if (outcome(JSON.parse(await play(old)) as Row) !== outcome(old))
        throw new Error(`${old.id} plays differently now: run without --keep`);
    }),
  );
  console.log(`kept ${kept.length} rows of ${keepCode}; ${sample.length} played again, identical`);
}
writeFileSync(FILE, rows.map((r) => JSON.stringify(r) + "\n").join(""));
const have = new Set(rows.map((r) => r.id));
const idOf = (j: Job | LineJob): string => (j.kind === "line" ? j.id : jobId(j));
const todo = [...allJobs(quick), ...lineJobs(quick)].filter((j) => !have.has(idOf(j)));
console.log(`code ${code}: ${have.size} games done, ${todo.length} to play`);

let next = 0;
let failed = 0;
async function worker(): Promise<void> {
  for (let j = todo[next++]; j; j = todo[next++]) {
    try {
      const line = await play(j);
      appendFileSync(FILE, line + "\n");
      rows.push(JSON.parse(line) as Row | LineRow);
      console.log(`${rows.length} ${idOf(j)}`);
    } catch (e) {
      failed++;
      console.log(`FAILED ${idOf(j)}: ${String(e).slice(0, 400)}`);
    }
  }
}
await Promise.all(Array.from({ length: parallel }, worker));
writeReport(rows);
console.log(`${rows.length} games, ${failed} failed -> docs/BALANCE_REPORT.md`);
if (failed) process.exitCode = 1;
