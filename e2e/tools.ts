import type { Page } from "@playwright/test";

/** Tools behind the toolbar's Improve button (Phase 114). */
const IMPROVE = ["Double", "Electrify", "Signals"];

/** Picks a tool by its label, opening its group first where it is in one. */
export async function pickTool(page: Page, name: string): Promise<void> {
  if (IMPROVE.includes(name))
    await page.getByRole("button", { name: "Improve", exact: true }).click();
  // the group's button takes the chosen tool's name as its text, but keeps its own label
  await page.getByRole("button", { name, exact: true }).click();
}
