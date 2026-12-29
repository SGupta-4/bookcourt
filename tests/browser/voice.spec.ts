import { test, expect, type Page } from "@playwright/test";

// Chrome plays a test tone as the microphone and grants access without a prompt.
test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function openObjection(page: Page) {
  await page.goto("/books/frankenstein/bedside");
  await button(page, "I’ve read this scene").click();
  await button(page, "Object").click();
  test.skip(
    !(await button(page, "Speak").isVisible()),
    "Voice needs SARVAM_API_KEY.",
  );
}
async function speak(page: Page) {
  await button(page, "Speak").click();
  await expect(page.getByText(/Listening/)).toBeVisible();
  await page.waitForTimeout(500);
  await button(page, "Stop").click();
}

test("speech is added after typed text and holds the submit button", async ({
  page,
}) => {
  const sent: { type?: string; bytes?: number }[] = [];
  await page.route("**/api/transcribe", async (route) => {
    sent.push({
      type: route.request().headers()["content-type"],
      bytes: route.request().postDataBuffer()?.length,
    });
    await route.fulfill({ json: { text: "Where is the proof?" } });
  });
  await openObjection(page);
  const text = page.locator("#objection");
  await text.fill("He held out a hand.");
  await button(page, "Speak").click();
  await expect(button(page, "Suggest a reason")).toBeDisabled();
  await text.fill("He only held out a hand.");
  await button(page, "Stop").click();
  await expect(text).toHaveValue(
    "He only held out a hand. Where is the proof?",
  );
  await expect(button(page, "Suggest a reason")).toBeEnabled();
  expect(sent).toHaveLength(1);
  expect(sent[0].type).toMatch(/^audio\//);
  expect(sent[0].bytes).toBeGreaterThan(0);
});
test("a long transcript is cut at the limit and says so", async ({ page }) => {
  await page.route("**/api/transcribe", (route) =>
    route.fulfill({ json: { text: "a".repeat(500) } }),
  );
  await openObjection(page);
  await speak(page);
  await expect(page.locator("#objection")).toHaveValue("a".repeat(400));
  await expect(page.getByText(/cut at 400/)).toBeVisible();
});
test("silence, failures and a blocked microphone keep the typed text", async ({
  page,
}) => {
  await openObjection(page);
  const text = page.locator("#objection");
  await text.fill("Typed.");
  for (const [response, message] of [
    [{ json: { text: "" } }, /No speech heard/],
    [{ status: 429, json: {} }, /Too many requests/],
    [{ status: 502, json: {} }, /Could not write that down/],
    [{ status: 503, json: {} }, /daily limit/],
  ] as const) {
    await page.route("**/api/transcribe", (route) => route.fulfill(response));
    await speak(page);
    await expect(page.getByText(message)).toBeVisible();
    await expect(text).toHaveValue("Typed.");
  }
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException("", "NotAllowedError"));
  });
  await button(page, "Speak").click();
  await expect(page.getByText(/Could not use the microphone/)).toBeVisible();
  await expect(button(page, "Suggest a reason")).toBeEnabled();
});
test("a recorder that fails releases the microphone and can be tried again", async ({
  page,
}) => {
  let sent = 0;
  await page.route("**/api/transcribe", (route) => {
    sent++;
    return route.fulfill({ json: { text: "Where is the proof?" } });
  });
  await openObjection(page);
  const text = page.locator("#objection");
  await text.fill("Typed.");
  await page.evaluate(() => {
    const tracks: MediaStreamTrack[] = [];
    const media = navigator.mediaDevices;
    const open = media.getUserMedia.bind(media);
    media.getUserMedia = async (wanted) => {
      const stream = await open(wanted);
      tracks.push(...stream.getTracks());
      return stream;
    };
    const Real = MediaRecorder;
    Object.assign(window, {
      live: () => tracks.filter((t) => t.readyState === "live").length,
      opened: () => tracks.length,
      break: (how: string) => {
        window.MediaRecorder = class extends Real {
          constructor(stream: MediaStream) {
            if (how === "create")
              throw new DOMException("", "NotSupportedError");
            super(stream);
          }
          start() {
            if (how === "start")
              throw new DOMException("", "NotSupportedError");
            super.start();
            if (how === "record")
              setTimeout(() => {
                this.dispatchEvent(new Event("error"));
                this.stop();
              }, 100);
          }
        };
      },
    });
  });
  const run = (code: string) => page.evaluate(code);
  for (const [i, how] of ["create", "start", "record"].entries()) {
    await run(`window.break("${how}")`);
    await button(page, "Speak").click();
    await expect.poll(() => run("window.opened()")).toBe(i + 1);
    await expect(page.getByText(/Could not use the microphone/)).toBeVisible();
    await expect(button(page, "Suggest a reason")).toBeEnabled();
    expect(await run("window.live()"), how).toBe(0);
    await expect(text).toHaveValue("Typed.");
  }
  expect(sent).toBe(0);
  await run('window.break("")');
  await speak(page);
  await expect(text).toHaveValue("Typed. Where is the proof?");
  expect(await run("window.live()")).toBe(0);
  expect(sent).toBe(1);
});
test("a player can speak their argument in a match", async ({ page }) => {
  await page.route("**/api/transcribe", (route) =>
    route.fulfill({ json: { text: "He was afraid." } }),
  );
  await page.goto("/books/frankenstein/bedside/versus");
  for (const [player, role] of [
    ["Player 1", "Prosecution lawyer"],
    ["Player 2", "Defense lawyer"],
  ])
    await page
      .getByRole("group", { name: player })
      .getByRole("button", { name: role, exact: true })
      .click();
  await button(page, "Start match").click();
  await expect(page.getByLabel("Your argument")).toBeVisible();
  test.skip(
    !(await button(page, "Speak").isVisible()),
    "Voice needs SARVAM_API_KEY.",
  );
  await speak(page);
  await expect(page.getByLabel("Your argument")).toHaveValue("He was afraid.");
});
