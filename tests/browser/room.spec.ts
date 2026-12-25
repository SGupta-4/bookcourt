import { test, expect, type Browser, type Page } from "@playwright/test";

const click = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
const heading = (page: Page, name: string | RegExp) =>
  expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 45000 });
/** Player 1 creates a match and player 2 joins from a separate browser with the code. */
async function connect(browser: Browser, caseId: string) {
  const one = await (await browser.newContext()).newPage();
  const two = await (
    await browser.newContext({ viewport: { width: 390, height: 844 } })
  ).newPage();
  await one.goto(`/books/frankenstein/${caseId}/versus`);
  await click(one, "Create join code");
  await heading(one, "Invite the other player");
  const code = (await one.locator(".join-code").textContent())!;
  await two.goto("/books/frankenstein");
  await two.getByLabel("Have a join code?").fill(code.toLowerCase());
  await click(two, "Join match");
  await heading(two, "Choose your role");
  await heading(one, "Choose your role");
  return { one, two, code };
}
async function vote(page: Page, choice: string, reason: string) {
  await click(page, choice);
  await page.getByLabel(/Explain your vote/).fill(reason);
  await click(page, "Submit vote");
}

test("two judges on separate devices vote privately and get one verdict", async ({
  browser,
}) => {
  const { one, two, code } = await connect(browser, "bedside");
  const three = await (await browser.newContext()).newPage();
  await three.goto("/rooms?code=" + code);
  await expect(three.getByText(/already has two players/)).toBeVisible();
  expect((await three.request.get("/api/rooms/" + code)).status()).toBe(404);

  await click(one, "Judge");
  await click(two, "Judge");
  await expect(one.getByText("Player 2: Judge")).toBeVisible();
  await click(one, "Start match");
  await heading(one, "Player 1: Judge");
  await heading(two, "Player 2: Judge");
  // A vote arriving from the other device must not clear a draft.
  await one.getByLabel(/Explain your vote/).fill("Half a thought");
  await vote(two, "Supported", "A private vote.");
  await heading(two, "Waiting for Player 1");
  const seen = await (await one.request.get("/api/rooms/" + code)).text();
  expect(seen).toContain("Player 2");
  expect(seen).not.toContain("A private vote.");
  await expect(one.getByLabel(/Explain your vote/)).toHaveValue(
    "Half a thought",
  );
  await vote(one, "Supported", "He fled in fear.");
  for (const page of [one, two]) {
    await heading(page, "Verdict: Supported");
    await expect(page.locator(".verdicts section")).toHaveCount(3);
  }
  expect(
    await two.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
test("two lawyers argue across devices and a refresh keeps the seat", async ({
  browser,
}) => {
  const { one, two } = await connect(browser, "abandonment");
  await click(one, "Prosecution lawyer");
  await click(two, "Prosecution lawyer");
  await expect(two.getByText(/must take opposite sides/)).toBeVisible();
  await click(two, "Defense lawyer");
  await expect(two.getByText("Player 1: Prosecution lawyer")).toBeVisible();
  await click(two, "Start match");
  await heading(two, "Waiting for Player 1");
  await one.reload();
  await heading(one, "Player 1: Prosecution");
  await one.getByRole("button", { name: /E5A/ }).click();
  await one.getByLabel("Your argument").fill("He was unable to endure it.");
  await click(one, "Submit argument");
  await heading(two, "Player 2: Defense");
  await expect(two.locator(".speech")).toContainText("unable to endure it");
  await two.getByRole("button", { name: /E5B/ }).click();
  await two.getByLabel("Your argument").fill("He was afraid.");
  await click(two, "Submit argument");
  for (const page of [one, two]) {
    await heading(page, /^Verdict: /);
    await expect(page.getByText(/Decided by AI judge/)).toBeVisible();
  }
});
test("the case list creates a match for the chosen case and takes a code", async ({
  browser,
}) => {
  const viewport = { width: 390, height: 844 };
  const one = await (await browser.newContext({ viewport })).newPage();
  const two = await (await browser.newContext()).newPage();
  const question = "Did Victor witness an attack at his bedside?";
  await one.goto("/books/frankenstein");
  expect(
    await one.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await one.getByLabel("Book and case").selectOption(question);
  await click(one, "Create join code");
  await heading(one, "Invite the other player");
  await expect(one.getByText(question)).toBeVisible();
  const code = (await one.locator(".join-code").textContent())!;
  await two.goto("/books/frankenstein");
  await two.getByLabel("Have a join code?").fill(code);
  await click(two, "Join match");
  await heading(two, "Choose your role");

  await two.goto("/books/frankenstein");
  await two.getByLabel("Book and case").selectOption(question);
  await click(two, "Share one device");
  await expect(two).toHaveURL(/\/books\/frankenstein\/bedside\/versus$/);
});
test("unknown codes and cross-origin requests are refused", async ({
  page,
  request,
}) => {
  await page.goto("/rooms?code=ZZZZZZ");
  await heading(page, "No match found");
  const headers = { Origin: "https://example.org" };
  const data = { caseId: "bedside" };
  expect((await request.post("/api/rooms", { headers, data })).status()).toBe(
    403,
  );
  expect(
    (
      await request.post("/api/rooms/ZZZZZZ", {
        headers,
        data: { type: "JOIN" },
      })
    ).status(),
  ).toBe(403);
  expect((await request.get("/api/rooms/ZZZZZZ")).status()).toBe(404);
});
