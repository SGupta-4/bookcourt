import { test, expect } from "vitest";
import { findChapters, playable, readBook } from "@/lib/client/book";
import { chapterLength } from "@/lib/shared/contracts";

const body = (word: string) => `${word} went home.\n`.repeat(60);
const titles = (text: string) =>
  playable(findChapters(text)).map((c) => c.title);

test("plain text splits at headings, without its contents list or license", () => {
  const text = [
    "License\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\n",
    "Letter 1\nCHAPTER II. The Road\nIII. THE HOUSE\n\n",
    `Letter 1\n\n${body("Anna")}`,
    `CHAPTER II. The Road\r\n\r\n${body("Boris")}letter from my sister\n`,
    `III. THE HOUSE\n${body("Clara")}`,
    "*** END OF THE PROJECT GUTENBERG EBOOK X ***\nLicense",
  ].join("");
  const chapters = playable(findChapters(text));
  expect(chapters.map((c) => c.title)).toEqual([
    "Letter 1",
    "CHAPTER II. The Road",
    "III. THE HOUSE",
  ]);
  expect(chapters[1].text).toMatch(/^Boris[^]*letter from my sister$/);
  expect(JSON.stringify(chapters)).not.toContain("License");
});
test("page headers join and long text splits without losing any of it", () => {
  const page = `Chapter 1\n${body("Anna")}`;
  expect(titles(page + page)).toEqual(["Chapter 1"]);
  const long = Array.from({ length: 9000 }, (_, i) => "w" + i).join(" ");
  const parts = playable(findChapters(long));
  expect(parts[0].title).toBe("Full text, part 1");
  expect(parts.map((p) => p.text).join(" ")).toBe(long);
  for (const { text } of [
    ...parts,
    ...playable(findChapters("x".repeat(50001))),
  ])
    expect(text.length).toBeLessThanOrEqual(chapterLength.max);
});
test("text files keep accents in common encodings and other files are refused", async () => {
  const text = body("Zoé");
  const utf16 = new Uint8Array(Buffer.from("\ufeff" + text, "utf16le"));
  for (const bytes of [
    text,
    new Uint8Array(Buffer.from(text, "latin1")),
    utf16,
  ]) {
    const book = await readBook(new File([bytes], "My_book.v2.TXT"));
    expect(book.title).toBe("My book.v2");
    expect(book.chapters[0].text).toMatch(/^Zoé/);
  }
  await expect(readBook(new File([text], "book.docx"))).rejects.toThrow(/PDF/);
  await expect(readBook(new File(["Hi"], "a.txt"))).rejects.toThrow(/little/);
});
