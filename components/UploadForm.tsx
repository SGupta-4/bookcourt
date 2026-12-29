"use client";
import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { BookError, OPENING, readBook, type Book } from "@/lib/client/book";
import { send } from "@/lib/client/send";
import type { UploadRequest } from "@/lib/shared/contracts";
import { split } from "@/lib/shared/text";

export function UploadForm() {
  const [book, setBook] = useState<Book | null>(null);
  const [index, setIndex] = useState(0);
  const [status, say] = useState("");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => setBusy(false), []);

  async function open(file?: File) {
    setBook(null);
    fail("");
    if (!file) return;
    setBusy(true);
    say("Reading your book…");
    try {
      const next = await readBook(file);
      setBook(next);
      // Front matter rarely makes a good case, so start at the first chapter.
      const first = next.chapters.findIndex(
        (c) => !c.title.startsWith(OPENING),
      );
      setIndex(Math.max(first, 0));
    } catch (e) {
      fail(
        e instanceof BookError
          ? e.message
          : "Could not read this file. It may be damaged, so try another copy.",
      );
    } finally {
      say("");
      setBusy(false);
    }
  }
  async function create() {
    const { title, author, chapters } = book!;
    const { title: chapter, text } = chapters[index];
    if (split(text).length < 2)
      return fail(
        "This chapter needs at least two sentences. Choose another chapter.",
      );
    setBusy(true);
    fail("");
    say("Writing your case. This can take up to a minute…");
    try {
      const body: UploadRequest = { title, author, chapter, text };
      const res = await send("/api/uploads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        location.assign("/books/uploads/" + (await res.json()).id);
        return;
      }
      fail(
        res.status === 429
          ? "Too many requests. Wait a minute and try again."
          : res.status === 503
            ? "New cases have reached their daily limit. Try again tomorrow."
            : "Could not write a case from this chapter. Try again or choose another chapter.",
      );
    } catch {
      fail("Could not reach BookCourt. Check your connection and try again.");
    }
    say("");
    setBusy(false);
  }

  return (
    <form
      className="paper upload"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <h3>Add a book</h3>
      <label htmlFor="book-file">PDF, EPUB or TXT file</label>
      <input
        id="book-file"
        type="file"
        accept=".pdf,.epub,.txt"
        disabled={busy}
        onChange={(e) => open(e.target.files?.[0])}
      />
      {book && (
        <>
          <label htmlFor="book-title">Title</label>
          <input
            id="book-title"
            required
            maxLength={120}
            value={book.title}
            disabled={busy}
            onChange={(e) => setBook({ ...book, title: e.target.value })}
          />
          <label htmlFor="book-chapter">Chapter</label>
          <select
            id="book-chapter"
            value={index}
            disabled={busy}
            onChange={(e) => setIndex(Number(e.target.value))}
          >
            {book.chapters.map((c, i) => (
              <option key={i} value={i}>
                {c.title}
              </option>
            ))}
          </select>
          <button className="primary" disabled={busy || !book.title.trim()}>
            Create case <ArrowRight />
          </button>
        </>
      )}
      {error && <div role="alert">{error}</div>}
      <p className="fine" role="status">
        {status ||
          "Your file stays on this device. The chapter you choose is sent to Sarvam, which writes the case. We save the case and two short quotations from the chapter."}
      </p>
    </form>
  );
}
