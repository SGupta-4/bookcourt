import { test, expect, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";

const lines = (word: string) =>
  Array.from({ length: 40 }, () => `Perhaps ${word} went home.`);

/** A one-page PDF. Readers rebuild the missing cross-reference table. */
function pdf(text: string[]) {
  const stream = `BT /F1 9 Tf 12 TL 40 760 Td ${text.map((l) => `(${l}) '`).join(" ")} ET`;
  return Buffer.from(`%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>
%%EOF`);
}
const html = (body: string) =>
  `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title/></head><body>${body}</body></html>`;
function epub(extra: Record<string, string> = {}) {
  const files = {
    "META-INF/container.xml": `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>`,
    "OPS/book.opf": `<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>The Gate</dc:title><dc:creator>A. Writer</dc:creator></metadata><manifest><item id="b" href="../text/two%20b.xhtml"/><item id="a" href="one.xhtml"/><item id="c" href="three.xhtml"/></manifest><spine><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>`,
    "OPS/one.xhtml": html(
      `<section id="pg-header"><h2>License</h2><p>${lines("Law").join(" ")}</p></section><h1>Chapter<br/>1</h1><h2>The Road</h2><p>${lines("Anna").join("</p><p>")}</p>`,
    ),
    "text/two b.xhtml": html(
      `<p>Still the road.</p><h2>The House</h2><p>${lines("Boris").join(" ")}</p>`,
    ),
    // The undeclared entity makes this invalid XHTML.
    "OPS/three.xhtml": html(`<p>Late&nbsp;night.</p>`).replace(
      "<title/>",
      "<title>x</title>",
    ),
    ...extra,
  };
  return Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries(files).map(([name, text]) => [name, strToU8(text)]),
      ),
    ),
  );
}
async function choose(page: Page, name: string, buffer: Buffer) {
  await page
    .getByLabel("PDF, EPUB or TXT file")
    .setInputFiles({ name, mimeType: "application/octet-stream", buffer });
}

test.beforeEach(async ({ page }) => {
  await page.goto("/books/frankenstein");
  const form = page.getByRole("heading", { name: "Add a book" });
  test.skip(!(await form.isVisible()), "Uploads need SARVAM_API_KEY.");
});

test("reads EPUB, PDF and TXT files in the browser and sends one chapter", async ({
  page,
}) => {
  const sent: Record<string, string>[] = [];
  await page.route("**/api/uploads", async (route) => {
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status: 502, json: {} });
  });
  const create = async () => {
    await page.getByRole("button", { name: "Create case" }).click();
    await expect(page.getByRole("alert").first()).toContainText(
      "Could not write a case",
    );
    return sent.at(-1)!;
  };
  const chapter = page.getByLabel("Chapter");

  await choose(page, "gate.epub", epub());
  await expect(page.getByLabel("Title")).toHaveValue("The Gate");
  await expect(chapter.locator("option")).toHaveText([
    "Chapter 1 · The Road",
    "The House",
  ]);
  const first = await create();
  expect(first).toMatchObject({ title: "The Gate", author: "A. Writer" });
  expect(first.text).toMatch(/Anna went home\.\s+Still the road\.$/);
  expect(first.text).not.toContain("Boris");
  await chapter.selectOption("The House");
  expect((await create()).text).toMatch(/^Perhaps Boris[^]*Late\snight\.$/);

  const chapters = ["Chapter 1", ...lines("Clara")];
  await choose(page, "scan_copy.pdf", pdf(chapters));
  // The first PDF also loads the PDF reader.
  await expect(page.getByLabel("Title")).toHaveValue("scan copy", {
    timeout: 20000,
  });
  expect(await create()).toMatchObject({
    chapter: "Chapter 1",
    text: lines("Clara").join("\n"),
  });
  await choose(page, "gate.txt", Buffer.from(chapters.join("\n")));
  expect((await create()).chapter).toBe("Chapter 1");
});

test("reads EPUBs with picture headings, a picture cover and loose markup", async ({
  page,
}) => {
  const text = (word: string) => `<p>${lines(word).join(" ")}</p>`;
  await choose(
    page,
    "odd.epub",
    epub({
      "OPS/book.opf": `<package xmlns="http://www.idpf.org/2007/opf"><manifest><item id="z" href="cover.svg"/><item id="a" href="one.xhtml"/><item id="b" href="100%25.xhtml"/><item id="c" href="50%.xhtml"/></manifest><spine><itemref idref="z"/><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>`,
      "OPS/cover.svg": "<svg/>",
      "OPS/one.xhtml": html(
        `<h1><img src="1.png" alt="Chapter 1"/></h1>${text("Anna")}<h1><img src="2.png"/></h1>${text("Boris")}`,
      ),
      // No namespace, so this parses as XML without a body.
      "OPS/100%.xhtml": `<html><body><h1>Chapter 3</h1>${text("Clara")}</body></html>`,
      "OPS/50%.xhtml": html(`<h1>Chapter 4</h1>${text("Dora")}`),
    }),
  );
  await expect(page.getByLabel("Chapter").locator("option")).toHaveText([
    "Chapter 1",
    "Section 2",
    "Chapter 3",
    "Chapter 4",
  ]);
});
test("a chapter with one sentence is refused before it is sent", async ({
  page,
}) => {
  let sent = 0;
  await page.route("**/api/uploads", (route) => {
    sent++;
    return route.fulfill({ status: 503, json: {} });
  });
  const text = [
    "Chapter 1",
    "on and ".repeat(120),
    "Chapter 2",
    ...lines("Anna"),
  ];
  await choose(page, "gate.txt", Buffer.from(text.join("\n")));
  const alert = page.locator(".upload [role=alert]");
  await page.getByRole("button", { name: "Create case" }).click();
  await expect(alert).toContainText("at least two sentences");
  expect(sent).toBe(0);
  await page.getByLabel("Chapter").selectOption("Chapter 2");
  await page.getByRole("button", { name: "Create case" }).click();
  await expect(alert).toContainText("daily limit");
  expect(sent).toBe(1);
});
test("says when the daily limit is used up", async ({ page }) => {
  await page.route("**/api/uploads", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await choose(page, "gate.epub", epub());
  await page.getByRole("button", { name: "Create case" }).click();
  await expect(page.getByRole("alert").first()).toContainText("daily limit");
});

test("explains files it cannot read", async ({ page }) => {
  const alert = page.locator(".upload [role=alert]");
  const locked = epub({ "META-INF/encryption.xml": "<e>OPS/one.xhtml</e>" });
  for (const [name, buffer, message] of [
    ["locked.epub", locked, "copy-protected"],
    ["broken.epub", Buffer.from("not a zip"), "damaged"],
    ["scan.pdf", pdf([]), "Scanned pages"],
    ["notes.docx", Buffer.from("x"), "Choose a PDF"],
  ] as const) {
    await choose(page, name, buffer);
    await expect(alert).toContainText(message);
    await expect(page.getByRole("button", { name: "Create case" })).toHaveCount(
      0,
    );
  }
});

test("rejects bad uploads and other readers' books", async ({ request }) => {
  const post = (data: object, headers = {}) =>
    request.post("/api/uploads", { data, headers });
  const book = { title: "T", author: "", chapter: "1", text: "x" };
  expect((await post(book)).status()).toBe(400);
  expect((await post(book, { Origin: "https://example.org" })).status()).toBe(
    403,
  );
  const other = "uploads/0123456789abcdef";
  expect((await request.get("/books/" + other)).status()).toBe(404);
  expect((await request.post("/api/trials/" + other)).status()).toBe(404);
});
