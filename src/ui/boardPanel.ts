/** Board meeting (Phase 111): three courses, each with what it gives and what it costs; pick one, then Choose. Also the line on the Finance panel. */
import { COURSES, HIGHER_IS_BETTER, type CourseEffect, type CourseId } from "../data/board";
import { chooseCourse } from "../sim/commands";
import type { GameState } from "../sim/state";
import { cardList, cardRow } from "./components/cardRow";
import { footerButton } from "./components/footer";
import { h } from "./h";
import { icon } from "./icons";
import { closePanel, openPanel } from "./panel";
import { strings } from "./strings";
import { showToast } from "./toast";
import { syncBoardBadge } from "./yearReportBadge";

/** "+8 % passenger and mail fares", what helps first. */
export function courseEffects(course: CourseId): Array<{ text: string; good: boolean }> {
  return (Object.entries(COURSES[course]) as Array<[CourseEffect, number]>)
    .map(([effect, factor]) => {
      const pct = Math.round((factor - 1) * 100);
      return {
        text: `${pct > 0 ? "+" : "\u2212"}${Math.abs(pct)} % ${strings.board.effects[effect]}`,
        good: factor > 1 === HIGHER_IS_BETTER.has(effect),
      };
    })
    .sort((a, b) => Number(b.good) - Number(a.good));
}

function effectLines(course: CourseId): HTMLElement {
  return h(
    "div",
    { className: "course-effects" },
    ...courseEffects(course).map((e) =>
      h("div", { className: e.good ? "tone-go" : "tone-signal" }, e.text),
    ),
  );
}

function courseText(name: string, course?: CourseId): HTMLElement {
  return h(
    "div",
    { className: "course-text" },
    h("div", { className: "course-name" }, name),
    course ? effectLines(course) : null,
  );
}

export function openBoardPanel(container: HTMLElement, state: GameState): void {
  const s = strings.board;
  let selected: CourseId | undefined;
  const choose = (course: CourseId): void => {
    if (!state.board || !chooseCourse(state, course).ok) return;
    syncBoardBadge(state);
    showToast(container, s.toast(s.courses[course], state.board.nextYear));
    closePanel();
  };
  const render = (): void => {
    const board = state.board;
    const offer = board?.offer ?? [];
    // Tap a course, then its own Choose button: one tap too many must not decide the next five years.
    const cards = offer.map((course) =>
      h(
        "div",
        {
          className: `course-card${course === selected ? " selected" : ""}`,
          "data-course": course,
          onClick: () => {
            if (selected === course) return;
            selected = course;
            render();
          },
        },
        courseText(s.courses[course], course),
        footerButton({
          kind: course === selected ? "primary" : "secondary",
          label: s.choose,
          ariaLabel: `${s.choose}: ${s.courses[course]}`,
          className: "board-choose",
          onClick: () => {
            if (selected === course) choose(course);
          },
        }),
      ),
    );
    const now = h(
      "div",
      { className: "course-card selected" },
      courseText(board?.course ? s.courses[board.course] : s.none, board?.course),
    );
    openPanel(container, {
      title: s.title,
      thumb: icon("goals"),
      body: [
        h("div", { className: "course-list" }, ...(offer.length > 0 ? cards : [now])),
        h("div", { className: "board-next" }, board ? s.next(board.nextYear) : ""),
      ],
      key: "board",
    });
  };
  render();
}

/** Finance panel: the course that holds, or that the board is waiting. Nothing before the first meeting. */
export function boardRow(container: HTMLElement, state: GameState): HTMLElement | null {
  const board = state.board;
  if (!board || (board.offer.length === 0 && !board.course)) return null;
  const s = strings.board;
  const waiting = board.offer.length > 0;
  return cardList(
    cardRow({
      testId: "board-row",
      className: waiting ? "board-waiting" : "",
      thumb: icon("goals"),
      title: waiting ? s.waiting : s.courses[board.course!],
      meta: waiting ? s.title : s.until(board.nextYear),
      chevron: true,
      onClick: () => openBoardPanel(container, state),
    }),
  );
}
