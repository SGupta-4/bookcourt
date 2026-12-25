import { chapterLength } from "@/lib/shared/contracts";

export type Chapter = { title: string; text: string };
export type Book = { title: string; author: string; chapters: Chapter[] };
/** An error whose message is written for the reader. */
export class BookError extends Error {}

/** The title of any text before the first chapter heading. */
export const OPENING = "Opening pages";
const tidy = (text: string | null | undefined) =>
  (text ?? "").replace(/\s+/g, " ").trim();

/** Reads a book in the browser, so the file itself is never uploaded. */
export async function readBook(file: File): Promise<Book> {
  const [, name, type] = file.name.match(/^(.*)\.(\w+)$/) ?? [];
  const bytes = new Uint8Array(await file.arrayBuffer());
  const book = { title: tidy(name?.replace(/_/g, " ")), author: "" };
  let sections: Chapter[];
  switch (type?.toLowerCase()) {
    case "txt":
      sections = findChapters(decode(bytes));
      break;
    case "pdf":
      sections = findChapters(await readPdf(bytes));
      break;
    case "epub": {
      const epub = await readEpub(bytes);
      book.title = epub.title || book.title;
      book.author = epub.author;
      sections = epub.sections;
      break;
    }
    default:
      throw new BookError("Choose a PDF, EPUB or TXT file.");
  }
  const chapters = playable(sections);
  if (!chapters.length)
    throw new BookError(
      type.toLowerCase() === "pdf"
        ? "This PDF has too little text to read. Scanned pages are images, so try an EPUB or TXT copy."
        : "This file has too little text for a case.",
    );
  return {
    title: book.title.slice(0, 120),
    author: book.author.slice(0, 120),
    chapters,
  };
}

function decode(bytes: Uint8Array) {
  const utf16 = { "255,254": "utf-16le", "254,255": "utf-16be" }[
    bytes.subarray(0, 2).join()
  ];
  try {
    return new TextDecoder(utf16 ?? "utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

async function readPdf(bytes: Uint8Array) {
  const { extractText } = await import("unpdf");
  try {
    const { text } = await extractText(bytes);
    return text
      .join("\n")
      .replace(/^\s*\d{1,4}\s*$/gm, "") // Page numbers.
      .replace(/(\p{L})-\n(\p{Ll})/gu, "$1$2"); // Words split across lines.
  } catch (e) {
    if ((e as Error).name === "PasswordException")
      throw new BookError(
        "This PDF needs a password. Remove it and try again.",
      );
    throw e;
  }
}

async function readEpub(bytes: Uint8Array) {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(bytes, {
    filter: (f) => /\.(x?html?|xml|opf)$/i.test(f.name),
  });
  const parse = (path: string, type: DOMParserSupportedType) => {
    if (!files[path]) throw new BookError("This EPUB is missing some files.");
    return new DOMParser().parseFromString(strFromU8(files[path]), type);
  };
  const all = (doc: Document, tag: string) => [
    ...doc.getElementsByTagNameNS("*", tag),
  ];
  const container = parse("META-INF/container.xml", "application/xml");
  const root = all(container, "rootfile")[0]?.getAttribute("full-path") ?? "";
  const opf = parse(root, "application/xml");
  const hrefs = new Map(
    all(opf, "item").map((i) => [i.id, i.getAttribute("href") ?? ""]),
  );
  const pages = all(opf, "itemref").map((ref) => {
    const href = hrefs.get(ref.getAttribute("idref") ?? "") ?? "";
    // Links are relative to the package file and can contain "..".
    const path = new URL(href, "http://epub/" + root).pathname.slice(1);
    try {
      return decodeURIComponent(path);
    } catch {
      return path; // A name with a bare "%".
    }
  });
  // Fonts can be listed here in a book that is not protected.
  const locked = files["META-INF/encryption.xml"];
  if (locked && pages.some((page) => strFromU8(locked).includes(page)))
    throw new BookError("This EPUB is copy-protected, so it cannot be read.");

  // The reading order can include pages without text, such as an SVG cover.
  const readable = pages.filter((page) => files[page]);
  if (!readable.length) throw new BookError("This EPUB is missing some files.");

  const sections: Chapter[] = [{ title: OPENING, text: "" }];
  let pending = "";
  for (const page of readable) {
    let doc = parse(page, "application/xhtml+xml");
    // Without its namespace, a page parses as XML that has no body.
    if (all(doc, "parsererror").length || !doc.body)
      doc = parse(page, "text/html");
    // Project Gutenberg adds its license as the last two.
    doc
      .querySelectorAll("script, style, #pg-header, #pg-footer")
      .forEach((e) => e.remove());
    doc.querySelectorAll("br").forEach((e) => e.replaceWith("\n"));
    doc.querySelectorAll("h1, h2, h3").forEach((h) => {
      // Some books set their chapter titles as pictures.
      const image = h.querySelector("img")?.getAttribute("alt");
      h.replaceWith(`\0${tidy(h.textContent) || tidy(image)}\0`);
    });
    doc
      .querySelectorAll("p, div, li, blockquote, h4, h5, h6, tr")
      .forEach((e) => e.append("\n\n"));
    // Text before the first heading continues the previous chapter.
    const [rest, ...parts] = (doc.body?.textContent ?? "").split("\0");
    sections.at(-1)!.text += "\n\n" + rest;
    for (let i = 0; i < parts.length; i += 2) {
      const [title, text] = [parts[i], parts[i + 1]];
      // "Chapter 1" and its name can be two headings in a row.
      if (!text.trim() && i + 2 < parts.length) pending = title;
      else {
        sections.push({
          title:
            [pending, title].filter(Boolean).join(" · ") ||
            "Section " + sections.length,
          text,
        });
        pending = "";
      }
    }
  }
  return {
    title: tidy(all(opf, "title")[0]?.textContent),
    author: tidy(all(opf, "creator")[0]?.textContent),
    // Some books style headings as plain paragraphs.
    sections: sections.length > 1 ? sections : findChapters(sections[0].text),
  };
}

const heading =
  /^[ \t]*((?:(?:Chapter|CHAPTER|Letter|LETTER|Stave|STAVE|Canto|CANTO)[ \t]+(?:the[ \t]+|THE[ \t]+)?[\p{Lu}\d][\p{L}\d-]*|[IVXLC]+\.[ \t]+\p{Lu}|(?:Prologue|PROLOGUE|Epilogue|EPILOGUE)\b|अध्याय).{0,60})$/gmu;

/** Splits plain text at lines that look like chapter headings. */
export function findChapters(source: string): Chapter[] {
  const text = source.replace(/\r\n?/g, "\n");
  const body =
    text.match(/\*\*\* ?START OF TH[^\n]*\n([^]*?)\*\*\* ?END OF TH/)?.[1] ??
    text;
  const found = [...body.matchAll(heading)];
  return [
    {
      title: found.length ? OPENING : "Full text",
      text: body.slice(0, found[0]?.index),
    },
    ...found.map((m, i) => ({
      title: tidy(m[1]),
      text: body.slice(m.index + m[0].length, found[i + 1]?.index),
    })),
  ];
}

/** Joins repeated page headers, drops contents lists and splits long chapters into parts. */
export function playable(sections: Chapter[]): Chapter[] {
  const { min, max } = chapterLength;
  const joined: Chapter[] = [];
  for (const { title, text } of sections) {
    const last = joined.at(-1);
    if (last?.title === title) last.text += "\n" + text;
    else joined.push({ title, text });
  }
  return joined.flatMap(({ title, text }) => {
    let rest = text.trim();
    const parts: string[] = [];
    while (rest.length > max) {
      const size = rest.length / Math.ceil(rest.length / max);
      const at = [rest.lastIndexOf("\n", size), rest.lastIndexOf(" ", size)];
      const cut = at.find((i) => i > size / 2) ?? Math.floor(size);
      parts.push(rest.slice(0, cut).trim());
      rest = rest.slice(cut).trim();
    }
    parts.push(rest);
    return parts
      .filter((part) => part.length >= min)
      .map((part, i) => ({
        title: title.slice(0, 60) + (parts.length > 1 ? `, part ${i + 1}` : ""),
        text: part,
      }));
  });
}
