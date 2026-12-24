# Your own book

A reader adds a PDF, EPUB or TXT file, picks a chapter and plays the case that Sarvam writes from it.

## Sub-features

- Reading: the browser extracts chapters. The file is never sent.
- Writing: the server sends one chapter to Sarvam and refuses a case that does not quote it.
- Playing: the case runs as one hearing, appears under **Your books** and can be replayed or deleted.

## How to get to it (user POV)

Choose **Browse cases**, then pick a file under **Your books**. Delete a case from **Saved progress** on its page.

## Driving it with Playwright

- **Run the file checks.** Use `npm run test:e2e -- upload`. These fake the model reply and spend no credits.
- **Write one real case.** Add a public-domain EPUB by hand and play it to a score. This spends Sarvam credits.

## Gotchas

The form is hidden without `SARVAM_API_KEY` or shared storage, and the browser tests then skip. A real case takes 15 to 40 seconds. Run live checks and the browser suite separately, because a busy development server exceeds the test timeouts.
