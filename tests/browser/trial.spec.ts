import { test, expect, type Page } from "@playwright/test";

const api = "/api/trials/frankenstein/abandonment";
const choose = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();
async function challenge(page: Page) {
  const passage = page
    .getByRole("article")
    .getByRole("button", { name: /I started from my sleep/ });
  await passage.click();
  await expect(passage).toHaveAttribute("aria-pressed", "true");
  await choose(page, "I’ve read this scene");
  await expect(
    page.getByText(/The creature tried to attack him/),
  ).toBeVisible();
  await choose(page, "Ask the witness");
  await choose(page, "What did you see?");
  await expect(page.getByText(/“one hand was stretched out/)).toBeVisible();
  await choose(page, "Object");
  await choose(page, "seemingly");
  await page
    .locator("#objection")
    .fill("Haath badhaya tha. Attack karne ka proof kahan hai?");
  await choose(page, "Suggest a reason");
  await expect(
    page.getByText(/reason selected|No suggestion available/i),
  ).toBeVisible({ timeout: 9000 });
  await choose(page, "Intent is inferred");
  await choose(page, "Submit objection");
  await expect(page.getByText("Objection sustained")).toBeVisible();
  await expect(page.getByText(/Victor saw a hand/)).toBeVisible();
  await choose(page, "Give a ruling");
}

test("the home page teaches the game, then opens the preloaded cases", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "How to play", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("link", { name: "Start game" }).first().click();
  await expect(page).toHaveURL(/\/books\/frankenstein$/);
  await page.getByRole("link", { name: "Start", exact: true }).first().click();
  await expect(page.getByText("Reading 1 of 2")).toBeVisible();
});
test("phone judge challenges, pauses, recalls and revises a ruling", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const first = await page.goto("/books/frankenstein/abandonment");
  expect(await first!.text()).not.toMatch(
    /cottagers|firewood|An outstretched hand|creature tried to attack/i,
  );
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await challenge(page);
  await choose(page, "Responsible");
  await page
    .locator("textarea")
    .fill("Victor abandoned a life he had just created.");
  await choose(page, "Save provisional ruling");
  await expect(page.getByText("Provisional ruling saved")).toBeVisible();
  await chooseLink(page, "Pause here");
  await chooseLink(page, "Resume");
  await choose(page, "Read next scene");
  await page.getByRole("button", { name: /I discovered also/ }).click();
  await choose(page, "I’ve read this scene");
  await choose(page, "Close exhibits for recall");
  await expect(page.getByText("From memory")).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(/I started from my sleep|abandoned a life/),
  ).toHaveCount(0);
  await choose(page, "An outstretched hand");
  await choose(page, "Check answer");
  await choose(page, "No");
  await choose(page, "The creature describes helping others");
  await choose(page, "Not responsible");
  await page
    .locator("textarea")
    .fill("Victor could not have known what happened later.");
  await choose(page, "Save final ruling");
  await expect(page.getByText(/Reasoning score · 10 \/ 10/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Not responsible", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Responsible", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
async function chooseLink(page: Page, name: string) {
  await page.getByRole("link", { name, exact: true }).click();
}
test("short case has a final ruling and its own replay", async ({ page }) => {
  await page.goto("/books/frankenstein/abandonment");
  await choose(page, "I’ve read this scene");
  await expect(
    page.getByText("Hear the arguments", { exact: true }),
  ).toBeVisible();
  await chooseLink(page, "Browse cases");
  await page
    .locator(".case-row", { hasText: "Did Victor witness" })
    .getByRole("link", { name: "Start" })
    .click();
  await challenge(page);
  await choose(page, "Unsupported");
  await page.locator("textarea").fill("We cannot infer his intent.");
  await choose(page, "Save final ruling");
  await expect(page.getByText(/Reasoning score · 4 \/ 4/)).toBeVisible();
  await expect(page.getByText(/Chapter 12/)).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await choose(page, "Replay");
  await expect(page.getByText("Reading 1 of 1")).toBeVisible();
  await page.goto("/books/frankenstein/abandonment");
  await expect(
    page.getByText("Hear the arguments", { exact: true }),
  ).toBeVisible();
});
test("only unlocked audio can be cached and replayed offline", async ({
  page,
  context,
}) => {
  const clip = api + "/audio/duty";
  await page.goto("/books/frankenstein/abandonment");
  const locked = await page.request.get(clip);
  expect(locked.status()).toBe(404);
  expect(locked.headers()["cache-control"]).toContain("no-store");

  await choose(page, "I’ve read this scene");
  const line = page.locator(".speech").first();
  const listen = line.getByRole("button", { name: "Listen" });
  const pause = line.getByRole("button", { name: "Pause" });
  const download = page.waitForResponse(clip);
  await listen.click();
  const response = await download;
  expect(response.status()).toBe(200);
  expect(response.headers()["cache-control"]).toBe("private, max-age=600");
  expect(response.headers().vary).toMatch(/\bCookie\b/i);
  await response.finished();
  await pause.click();
  expect((await page.request.get(api + "/audio/care")).status()).toBe(404);

  await context.setOffline(true);
  await listen.click();
  await expect(pause).toBeVisible();
});
test("rejects sealed evidence, stale writes and cross-origin actions", async ({
  request,
}) => {
  const action = (type: string, payload = {}, version = 0) =>
    request.post(api + "/action", { data: { version, type, payload } });
  expect((await action("MARK_READ")).status()).toBe(428);
  await request.post("/api/reader");
  expect((await request.get(api + "/audio/care")).status()).toBe(404);
  expect((await action("PIN", { id: "E12A" })).status()).toBe(422);
  expect((await action("NEXT_READING", { chapter: 12 })).status()).toBe(400);
  expect((await action("NEXT_READING")).status()).toBe(422);
  expect((await action("MARK_READ")).status()).toBe(200);
  expect((await action("RESTART")).status()).toBe(409);
  const wrong = await request.post(api + "/action", {
    headers: { Origin: "https://example.org" },
    data: { version: 1, type: "RESTART", payload: {} },
  });
  expect(wrong.status()).toBe(403);
  expect((await request.post("/api/trials/unknown/bedside")).status()).toBe(
    404,
  );
  await request.delete(api);
  const restarted = await (await request.post(api)).json();
  expect(restarted.phase).toBe("read");
});
test("two tabs that start together belong to one reader", async ({
  context,
}) => {
  const tabs = [await context.newPage(), await context.newPage()];
  let asked = 0;
  // Hold the first tab's cookie until the second tab needs one too.
  let refused = 0;
  await context.route("**/action", async (route) => {
    const res = await route.fetch();
    if (res.status() === 428) refused++;
    await route.fulfill({ response: res });
  });
  await context.route("**/api/reader", async (route) => {
    asked++;
    await expect.poll(() => refused).toBe(2);
    await route.continue();
  });
  await tabs[0].goto("/books/frankenstein/abandonment");
  await tabs[1].goto("/books/frankenstein/bedside");
  await Promise.all(tabs.map((tab) => choose(tab, "I’ve read this scene")));
  for (const tab of tabs) {
    const heard = tab.getByRole("button", { name: "Ask the witness" });
    await expect(heard).toBeVisible();
    await tab.reload();
    await expect(heard).toBeVisible();
  }
  expect(asked).toBe(2);
});
test("a save whose reply is lost keeps the written ruling", async ({
  page,
}) => {
  await page.goto("/books/frankenstein/bedside");
  await choose(page, "I’ve read this scene");
  await choose(page, "Let it stand");
  await expect(page.getByText("To save, pin a passage above.")).toBeVisible();
  await choose(page, "Uncertain");
  await page.locator("#reason").fill("A hand is not an attack.");
  const passage = page.locator(".citation", { hasText: "I started from" });
  await page.route(
    "**/action",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await passage.click();
  await expect(page.getByText(/Could not save this step/)).toBeVisible();
  await passage.click();
  await expect(page.getByText(/loaded your latest progress/)).toBeVisible();
  await expect(passage).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#reason")).toHaveValue("A hand is not an attack.");
  await choose(page, "Save final ruling");
  await expect(page.getByText(/Reasoning score/)).toBeVisible();
});
test("closing a dialog returns to the button that opened it", async ({
  page,
}) => {
  await page.goto("/books/frankenstein/bedside");
  for (const name of ["How to play", "Saved progress"]) {
    const opener = page.getByRole("button", { name, exact: true });
    await opener.press("Enter");
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
  }
});
for (const action of ["double-clicking Listen", "switching lines"]) {
  test(`${action} while loading still lets the line play`, async ({ page }) => {
    await page.goto("/books/frankenstein/bedside");
    await choose(page, "I’ve read this scene");
    const line = page.locator(".speech").first();
    const listen = line.getByRole("button", { name: "Listen" });
    const loading = Promise.withResolvers<void>();
    await page.route("**/audio/doubt", async (route) => {
      await loading.promise;
      await route.continue();
    });
    if (action === "double-clicking Listen") {
      await listen.dblclick();
    } else {
      await listen.click();
      await page.getByRole("button", { name: "Listen" }).nth(1).click();
      await expect(
        page.getByRole("button", { name: "Pause", exact: true }),
      ).toBeVisible();
    }
    loading.resolve();
    await listen.click();
    await expect(line.getByRole("button", { name: "Pause" })).toBeVisible();
  });
}
test("a missing clip falls back to captions", async ({ page }) => {
  await page.route("**/audio/*", (route) => route.fulfill({ status: 404 }));
  await page.goto("/books/frankenstein/bedside");
  await choose(page, "I’ve read this scene");
  await page.getByRole("button", { name: "Listen" }).first().click();
  await expect(page.getByText("Audio unavailable · captions on")).toBeVisible();
});
test("the phone evidence button stays below the hearing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/books/frankenstein/bedside");
  await choose(page, "I’ve read this scene");
  await choose(page, "Object");
  const panel = (await page.getByRole("article").boundingBox())!;
  const pill = (await page.locator(".phone-evidence").boundingBox())!;
  expect(pill.y).toBeGreaterThanOrEqual(panel.y + panel.height);
});
test("the Hindi case plays from the case list and keeps its result", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/books/frankenstein");
  const row = page.locator(".case-row", { hasText: "नमक का दारोगा" });
  await expect(row.getByRole("link", { name: "Two players" })).toHaveCount(0);
  await row.getByRole("link", { name: "Start" }).click();
  await page.locator(".passage", { hasText: "कदाचित" }).click();
  const clip = "/api/trials/namak-ka-daroga/vanshidhar/audio/";
  expect((await page.request.get(clip + "claim")).status()).toBe(404);
  await choose(page, "I’ve read this scene");
  await expect(page.getByText("Captions only")).toHaveCount(0);
  await page.getByRole("button", { name: "Listen" }).first().click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  for (const question of [0, 1]) {
    await choose(
      page,
      question ? "जीत जाते तो वंशीधर कैसे चलते?" : "Ask the witness",
    );
    if (!question) await choose(page, "अदालत के बाहर क्या हुआ?");
    await expect(
      page
        .locator(".speech", { hasText: "Verbatim" })
        .getByRole("button", { name: "Listen" }),
    ).toBeVisible();
    const res = await page.request.get(clip + "witness-" + question);
    expect(res.headers()["content-type"]).toBe("audio/wav");
  }
  await choose(page, "Object");
  await choose(page, "कदाचित");
  await choose(page, "यह केवल अनुमान है");
  await choose(page, "Submit objection");
  await expect(page.getByText("Objection sustained")).toBeVisible();
  await choose(page, "Give a ruling");
  await choose(page, "साबित नहीं");
  await page.locator("#reason").fill("यह केवल अनुमान है।");
  await choose(page, "Save final ruling");
  await expect(page.getByText("Reasoning score · 4 / 4")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Reasoning score · 4 / 4")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  const versus = await page.goto("/books/namak-ka-daroga/vanshidhar/versus");
  expect(versus!.status()).toBe(404);
});
test("missing pages offer a way back", async ({ page }) => {
  const res = await page.goto("/books/frankenstein/unknown");
  expect(res!.status()).toBe(404);
  await page.getByRole("link", { name: "Browse cases" }).last().click();
  await expect(page).toHaveURL(/\/books\/frankenstein$/);
});
test("going back keeps pins, objection and drafts, and warns before recall help", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/books/frankenstein/abandonment");
  const heading = (name: string) =>
    expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  const reason = page.locator("#reason");

  // Close the witness and objection panels without leaving the hearing.
  await choose(page, "I’ve read this scene");
  await choose(page, "Ask the witness");
  await choose(page, "What did you see?");
  await expect(page.getByText(/“one hand was stretched out/)).toBeVisible();
  await choose(page, "Back to arguments");
  await expect(page.getByText(/“one hand was stretched out/)).toHaveCount(0);
  await choose(page, "Object");
  await choose(page, "seemingly");
  await choose(page, "Back to reading");
  await expect(page.getByText("Reading 1 of 2")).toBeVisible();

  // An unfinished objection survives; a sustained one and the pin are saved.
  await page
    .getByRole("article")
    .getByRole("button", { name: /I started from my sleep/ })
    .click();
  await choose(page, "I’ve read this scene");
  await expect(
    page.getByRole("button", { name: "seemingly", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await choose(page, "Intent is inferred");
  await choose(page, "Submit objection");
  await choose(page, "Give a ruling");
  await choose(page, "Responsible");
  await reason.fill("Victor abandoned a life.");
  await choose(page, "Back to arguments");
  await expect(page.getByText("Objection sustained")).toBeVisible();
  await choose(page, "Give a ruling");
  await expect(reason).toHaveValue("Victor abandoned a life.");

  // Completed steps in the progress list go back too.
  await choose(page, "Read the scene");
  await choose(page, "I’ve read this scene");
  await choose(page, "Give a ruling");
  await expect(reason).toHaveValue("Victor abandoned a life.");
  await choose(page, "Save provisional ruling");

  await choose(page, "Read next scene");
  await page.getByRole("button", { name: /I discovered also/ }).click();
  await choose(page, "I’ve read this scene");
  await choose(page, "Close exhibits for recall");
  await choose(page, "Back to arguments");
  await choose(page, "Stay on recall");
  await heading("From memory");
  await expect(page.getByText("Assisted recall")).toHaveCount(0);
  await choose(page, "Back to arguments");
  await choose(page, "Go back with help");
  await heading("Hear the arguments");
  await choose(page, "Close exhibits for recall");
  await expect(page.getByText("Assisted recall")).toBeVisible();
  await choose(page, "An outstretched hand");
  await choose(page, "Check answer");
  // Once answered, going back does not ask the recall question again.
  await choose(page, "Back to arguments");
  await choose(page, "Give a ruling");
  await heading("Final ruling");
  expect(
    await page.evaluate(() => document.body.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
