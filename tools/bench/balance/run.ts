/**
 * Phase 98: plays every game of the balance report and writes it. Resumable: stop it and start it again, finished games are kept as long as the
 * game and player code is the same; after a change of either everything is played again.
 *   npm run balance [-- --quick] [--parallel=4]     (all maps, starts, Normal and Hard, both players; --quick: fewer seeds)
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
const rows: Array<Row | LineRow> = existsSync(FILE)
  ? readFileSync(FILE, "utf8")
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l) as Row | LineRow)
      .filter((r) => r.code === code)
  : [];
writeFileSync(FILE, rows.map((r) => JSON.stringify(r) + "\n").join(""));
const have = new Set(rows.map((r) => r.id));
const idOf = (j: Job | LineJob): string => (j.kind === "line" ? j.id : jobId(j));
const todo = [...allJobs(quick), ...lineJobs(quick)].filter((j) => !have.has(idOf(j)));
console.log(`code ${code}: ${have.size} games done, ${todo.length} to play`);

const exec = promisify(execFile);
let next = 0;
let failed = 0;
async function worker(): Promise<void> {
  for (let j = todo[next++]; j; j = todo[next++]) {
    try {
      const { stdout } = await exec(
        process.execPath,
        j.kind === "line"
          ? [
              "--import",
              "tsx",
              "tools/bench/balance/firstLines.ts",
              ...[j.map, j.start, j.seed, j.id, code].map(String),
            ]
          : ["--import", "tsx", "tools/bench/balance/one.ts", JSON.stringify(j), code],
        { maxBuffer: 1 << 26 },
      );
      const line = stdout.split("\n").find((l) => l.startsWith("ROW "));
      if (!line) throw new Error("no ROW line");
      appendFileSync(FILE, line.slice(4) + "\n");
      rows.push(JSON.parse(line.slice(4)) as Row | LineRow);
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
