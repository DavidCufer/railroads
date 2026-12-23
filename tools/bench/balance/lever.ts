/** Phase 98: one balance game with changed data tables, for trying a tuning before touching the game (never writes to the report's rows).
 *   FREIGHT_RATE=0.7 P79_DIFF="hard:revenueMult=0.9" npx tsx tools/bench/balance/lever.ts '<job json>' <label>
 * Knobs: tools/bench/p79Env.ts and p90Env.ts. */
import "../p79Env";
import "../p90Env";
import "./one";
