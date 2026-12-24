import { test, expect, type Page } from "@playwright/test";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
async function start(
  page: Page,
  caseId: string,
  first: string,
  second: string,
) {
  await page.goto(`/books/frankenstein/${caseId}/versus`);
  await seat(page, 1, first);
  await seat(page, 2, second);
  await click(page, "Start match");
}
const seat = (page: Page, player: number, role: string) =>
  page
    .getByRole("group", { name: "Player " + player })
    .getByRole("button", { name: role, exact: true })
    .click();
const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 45000 });
async function argue(page: Page, passage: RegExp, text: string) {
  await page.getByRole("button", { name: passage }).click();
  await page.getByLabel("Your argument").fill(text);
  await click(page, "Submit argument");
}
async function vote(page: Page, choice: string, reason: string) {
  await click(page, choice);
  await page.getByLabel(/Explain your vote/).fill(reason);
  await click(page, "Submit vote");
}

test("two lawyers argue and an AI judge decides", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/books/frankenstein");
  await page.getByRole("link", { name: "Two players" }).first().click();
  await seat(page, 1, "Defense lawyer");
  await seat(page, 2, "Defense lawyer");
  await expect(page.getByText(/must take opposite sides/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start match" }),
  ).toBeDisabled();
  await seat(page, 2, "Prosecution lawyer");
  await click(page, "Start match");
  await heading(page, "Player 2: Prosecution");
  await argue(page, /E5A/, "He was unable to endure the being he created.");
  await heading(page, "Player 1: Defense");
  await expect(
    page.getByText(/unable to endure the being/).last(),
  ).toBeVisible();
  await argue(page, /E5B/, "He was afraid.");
  await heading(page, /^Verdict: /);
  await expect(page.getByText(/Decided by AI judge/)).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("two judges and an AI judge decide by majority", async ({ page }) => {
  await start(page, "bedside", "Judge", "Judge");
  await heading(page, "Player 1: Judge");
  await expect(page.locator(".speech")).toHaveCount(2);
  await vote(page, "Supported", "A private first vote.");
  await heading(page, "Player 2: Judge");
  await expect(page.getByText("A private first vote.")).toHaveCount(0);
  await expect(page.locator('.trial [aria-pressed="true"]')).toHaveCount(0);
  await vote(page, "Supported", "He fled in fear.");
  await heading(page, "Verdict: Supported");
  await expect(page.getByText(/Majority vote, (3 to 0|2 to 1)/)).toBeVisible();
  await expect(page.locator(".verdicts section")).toHaveCount(3);
});
test("one lawyer faces an AI lawyer and the human judge decides after a retry", async ({
  page,
}) => {
  await page.route("**/match", (route) => route.abort(), { times: 1 });
  await start(page, "abandonment", "Judge", "Defense lawyer");
  await click(page, "Try again");
  await heading(page, "Player 2: Defense");
  await argue(page, /E5B/, "He fled an outstretched hand.");
  await heading(page, "Player 1: Judge");
  await vote(page, "Not responsible", "Fear explains it.");
  await heading(page, "Verdict: Not responsible");
  await expect(page.getByText("Decided by Player 1.")).toBeVisible();
  await click(page, "Play again");
  await heading(page, "Choose your roles");
});
