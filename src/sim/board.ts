/** Board meetings (Phase 111): which courses are on offer, which one holds, and what it changes. Numbers: src/data/board.ts. */
import {
  COURSES,
  COURSES_OFFERED,
  COURSE_IDS,
  MEETING_YEARS,
  type CourseEffect,
  type CourseId,
} from "../data/board";
import { pushNews } from "./news";
import { createRng, nextInt } from "./rng";
import type { GameState } from "./state";
import { calendarFromTicks } from "./time";

export interface BoardState {
  /** The calendar year of the next meeting (always a New Year's Day). */
  nextYear: number;
  /** Courses on the table since the last meeting; empty once one is chosen. */
  offer: CourseId[];
  /** The course that holds until the next meeting, if one was chosen. */
  course?: CourseId;
  /** Past choices, for the history: the year each was made in. */
  chosen: Array<{ year: number; course: CourseId }>;
}

export function createBoard(year: number): BoardState {
  return { nextYear: year + MEETING_YEARS, offer: [], chosen: [] };
}

/** The factor the present course puts on `effect`; 1 without one. */
export function courseMult(state: GameState, effect: CourseEffect): number {
  const course = state.board?.course;
  return course ? (COURSES[course][effect] ?? 1) : 1;
}

/** Courses worth offering now: not the one that just ended, and no cheaper loans to a railway without any. */
function eligible(state: GameState, last: CourseId | undefined): CourseId[] {
  return COURSE_IDS.filter((c) => c !== last && (c !== "bankers" || state.finance.loans > 0));
}

/** At New Year: when a meeting is due the old course ends and three new ones are laid on the table. */
export function yearlyBoardStep(state: GameState): void {
  const { year } = calendarFromTicks(state.startYear, state.ticks);
  const board = (state.board ??= createBoard(year));
  if (year < board.nextYear) return;
  board.nextYear = year + MEETING_YEARS;
  if (state.scenario?.status === "active") return; // a scenario is a set task: its terms do not change on the way
  const last = board.course;
  delete board.course;
  board.offer = [];
  if (state.trains.length === 0) return; // nothing to steer yet
  // Own stream from (seed, year): the board never moves anything else in the game.
  const rng = createRng((state.seed ^ (year * 2654435761) ^ 0x424f) >>> 0);
  const pool = eligible(state, last);
  while (board.offer.length < COURSES_OFFERED && pool.length > 0)
    board.offer.push(...pool.splice(nextInt(rng, 0, pool.length - 1), 1));
  pushNews(state, { kind: "board" });
}

/** The player's choice; false when that course is not on the table. */
export function chooseCourseImpl(state: GameState, course: CourseId): boolean {
  const board = state.board;
  if (!board?.offer.includes(course)) return false;
  board.course = course;
  board.offer = [];
  board.chosen.push({ year: calendarFromTicks(state.startYear, state.ticks).year, course });
  return true;
}
