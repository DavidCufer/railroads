/**
 * Phase 98: plays every game of the balance report and writes it. Resumable: stop it and start it again, finished games are kept as long as the
 * game and player code, the map and its rates and goals (`stampOf`) are the same.
 *   npm run balance [-- --quick] [--parallel=4]     (all maps, starts, Normal and Hard, both players; --quick: fewer seeds)
 *   --keep=<old code> --replay=<regex>: after a change that can only touch some games. Keeps the old code's rows whose id does not match (Hard or
 *     simple player only: "/hard/|/simple/"; one map: "/us-west/") and plays three of them again: if one differs by a dollar, the run stops.
 *   --skip=<regex>: leaves games out for now (a map that is being calibrated); the next run plays them.
 * Rows: docs/bench/balance.jsonl. Report: docs/BALANCE_REPORT.md (report.ts). To set a map's rates and goals: calibrate.ts.
 */
import { writeFileSync } from "node:fs";
import { fingerprint, idOf, play, playAll, readRows, stampOf } from "./games";
import { writeReport } from "./report";
import { allJobs, lineJobs, type Row } from "./targets";

const FILE = "docs/bench/balance.jsonl";
const option = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const quick = process.argv.includes("--quick");
const parallel = Number(option("parallel") ?? 4);
const code = fingerprint();

const keepCode = option("keep");
const replay = option("replay");
if (keepCode && !replay)
  throw new Error("--keep needs --replay: which games can the change touch?");
const stored = readRows(FILE).filter((r) => r.stamp === stampOf(r));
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
  // a ten-year game also outlives a new goal amount (`stampOf`), so its goals are not compared
  const outcome = (r: Row): string =>
    JSON.stringify([r.profit, r.revenue, r.netWorth, r.kind === "goal" ? r.goals : 0]);
  await Promise.all(
    sample.map(async (old) => {
      if (outcome(JSON.parse(await play(old, code)) as Row) !== outcome(old))
        throw new Error(`${old.id} plays differently now: run without --keep`);
    }),
  );
  console.log(`kept ${kept.length} rows of ${keepCode}; ${sample.length} played again, identical`);
}
writeFileSync(FILE, rows.map((r) => JSON.stringify(r) + "\n").join(""));
const have = new Set(rows.map((r) => r.id));
const skip = option("skip");
const todo = [...allJobs(quick), ...lineJobs(quick)].filter(
  (j) => !have.has(idOf(j)) && !(skip && new RegExp(skip).test(idOf(j))),
);
console.log(`code ${code}: ${have.size} games done, ${todo.length} to play`);
const played = await playAll(todo, { file: FILE, code, parallel });
rows.push(...played.rows);
writeReport(rows);
console.log(`${rows.length} games, ${played.failed} failed -> docs/BALANCE_REPORT.md`);
if (played.failed) process.exitCode = 1;
