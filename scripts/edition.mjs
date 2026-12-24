// Verifies the pinned pg84.txt and regenerates edition.json. Run: node scripts/edition.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../content/books/frankenstein/pg84/", import.meta.url);

// Hash LF text: git autocrlf changes the raw bytes between Windows and Linux checkouts.
const SHA256_LF = "c81dab38cf527498f1d6ad6328f12254d759e49a1e64217e68fb1c0ebbfec908";

// Each excerpt runs from `from` through `to` inside the one paragraph that holds `quote`.
const EXHIBITS = [
  {
    id: "E5A",
    sectionId: "c05",
    narrator: "Victor Frankenstein",
    from: "Unable to endure the aspect",
    quote: "I rushed out of the room",
    to: "unable to compose my mind to sleep.",
  },
  {
    id: "E5B",
    sectionId: "c05",
    narrator: "Victor Frankenstein",
    from: "I started from my sleep with horror;",
    quote: "one hand was stretched out, seemingly to detain me",
    to: "but I escaped and rushed downstairs.",
  },
  {
    id: "E12A",
    sectionId: "c12",
    narrator: "The creature",
    from: "This trait of kindness moved me sensibly.",
    quote: "I abstained and satisfied myself with berries, nuts, and roots",
    to: "which I gathered from a neighbouring wood.",
  },
  {
    id: "E12B",
    sectionId: "c12",
    narrator: "The creature",
    from: "I discovered also another means",
    quote: "brought home firing sufficient for the consumption of several days",
    to: "for the consumption of several days.",
  },
];

const source = readFileSync(new URL("pg84.txt", dir), "utf8").replaceAll("\r\n", "\n");
const sha256 = createHash("sha256").update(source).digest("hex");
assert.equal(sha256, SHA256_LF, "pg84.txt is not the pinned edition");

// Body headings start at column 0. Table-of-contents entries are indented.
const sections = [];
let paragraph = null;
let ended = false;
for (const [i, line] of source.split("\n").entries()) {
  if (line.startsWith("*** END OF THE PROJECT GUTENBERG EBOOK")) {
    ended = true;
    break;
  }
  const heading = line.match(/^(Letter|Chapter) (\d+)$/);
  if (heading) {
    const [title, type, number] = heading;
    const id = type[0].toLowerCase() + number.padStart(2, "0");
    sections.push({ id, type: type.toLowerCase(), order: sections.length + 1, title, line: i + 1, paragraphs: [] });
    paragraph = null;
  } else if (!line.trim()) {
    paragraph = null;
  } else if (sections.length) {
    if (!paragraph) sections.at(-1).paragraphs.push((paragraph = { line: i + 1, text: "" }));
    paragraph.text = `${paragraph.text} ${line}`.replace(/\s+/g, " ").trim();
  }
}
assert(ended, "end marker missing");
assert.deepEqual(
  sections.map((s) => s.title),
  [
    ...Array.from({ length: 4 }, (_, i) => `Letter ${i + 1}`),
    ...Array.from({ length: 24 }, (_, i) => `Chapter ${i + 1}`),
  ],
);
assert(sections.every((s) => s.paragraphs.length), "empty section");

const paragraphId = (section, index) => `${section.id}-p${String(index + 1).padStart(3, "0")}`;
const exhibits = {};
const anchors = {};
for (const { id, sectionId, narrator, from, quote, to } of EXHIBITS) {
  const section = sections.find((s) => s.id === sectionId);
  const matches = section.paragraphs.filter((p) => p.text.includes(quote));
  assert.equal(matches.length, 1, `${id}: quote must be in exactly one paragraph`);
  const { text: full } = matches[0];
  for (const part of [from, quote, to]) assert.equal(full.split(part).length, 2, `${id}: "${part}" must occur once`);
  const text = full.slice(full.indexOf(from), full.indexOf(to) + to.length);
  const start = text.indexOf(quote);
  assert(start >= 0, `${id}: excerpt must contain the quote`);
  exhibits[id] = { id, sectionId, paragraphIds: [paragraphId(section, section.paragraphs.indexOf(matches[0]))], narrator, text };
  anchors[id] = { quote, start, end: start + quote.length };
}

const edition = {
  bookId: "frankenstein",
  editionId: "pg84",
  title: "Frankenstein; or, The Modern Prometheus",
  author: "Mary Wollstonecraft Shelley",
  language: "en",
  source: {
    publisher: "Project Gutenberg",
    ebook: 84,
    url: "https://www.gutenberg.org/ebooks/84",
    textUrl: "https://www.gutenberg.org/cache/epub/84/pg84.txt",
    updated: "2026-02-10",
    retrieved: "2026-12-24",
    license: "https://www.gutenberg.org/policy/license.html",
    file: "pg84.txt",
    sha256,
    normalization:
      "sha256 covers the UTF-8 text with CRLF converted to LF. Paragraphs are blank-line-separated blocks with whitespace runs collapsed to one space. Spelling and punctuation are unchanged.",
  },
  // `paragraphs` maps each stable paragraph ID to its first line in the source file.
  sections: sections.map((s) => ({
    ...s,
    paragraphs: Object.fromEntries(s.paragraphs.map((p, i) => [paragraphId(s, i), p.line])),
  })),
  exhibits,
  // `start` and `end` are offsets into the exhibit text.
  anchors,
};
writeFileSync(new URL("edition.json", dir), JSON.stringify(edition, null, 2) + "\n");

const words = (id) => exhibits[id].text.split(" ").length;
console.log(`${sections.length} sections, ${sections.reduce((n, s) => n + s.paragraphs.length, 0)} paragraphs`);
for (const id in exhibits) console.log(`${id} ${exhibits[id].paragraphIds} ${words(id)} words`);
