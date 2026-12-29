<img src="assets/icon.svg" width="64" height="64" alt="">

# BookCourt

[Play the Frankenstein preview](https://playbookcourt.vercel.app) or [browse cases](https://playbookcourt.vercel.app/books/frankenstein).

The defense says the creature tried to attack Victor. Which word in Mary Shelley's account makes that claim uncertain? Read the passage, question the witness, object and give a ruling.

Case 001 uses selected scenes from Chapters 5 and 12. The second scene opens only after a provisional ruling and an explicit choice to continue. Case 002 ends at the bedside. Within a hearing, readers can go back to the reading or the arguments. Going back before answering the recall question counts as assisted recall. Scores reward evidence and reasoning. Either verdict can earn full credit.

The case list also has a Hindi case from Premchand's *Namak ka Daroga* (1917). The honest inspector Vanshidhar leaves court with a proud stride after losing. Did defeat make him proud? The passages, arguments and verdicts are in Hindi, and the buttons are in English. It is a single hearing for one player, with Hindi voices.

## Play with two people

Choose **Browse cases**, then pick a case under **Two players** or choose **Two players** next to a case. Each player picks prosecution lawyer, defense lawyer or judge. The match covers the opening scene.

- **One device:** choose **Share one device**, pick both roles and pass the device between turns. The match is not saved.
- **Separate devices:** choose **Create join code** and send the code or link. The other player enters the code under **Browse cases**, or opens the link and chooses **Join match**. Each player keeps their seat after a refresh in the same browser. A match expires a day after its last move.

| Roles | AI plays | Verdict |
| --- | --- | --- |
| Two lawyers | Judge | AI judge |
| Two judges | Both lawyers and a third judge | Majority of three votes |
| One of each | The other lawyer | The human judge |

Judges choose between the two positions argued, so three votes always produce a majority. With `SARVAM_API_KEY` set, Sarvam 105B writes the AI turns. If a request fails, an AI lawyer uses the scripted argument, and players can ask an AI judge again. Without the key, or once a daily limit is reached, the AI judge compares each argument's wording with the passage it cites. This cannot weigh reasoning or read Hindi. The result labels these turns.

## Add your own book

Choose **Browse cases**, then pick a PDF, EPUB or TXT file under **Your books**. Choose a chapter and select **Create case**. Sarvam 105B writes a question, both arguments and the feedback, which usually takes 20 to 45 seconds. The case then plays like Case 002: find the word that shows the witness is guessing, object and give a ruling.

- **Reading the file:** the browser extracts the text, and the file is never uploaded. Only the chosen chapter's text goes to the server and Sarvam. The server saves the case and two quotations, not the chapter. Each quotation is at most 200 characters, and together they are at most half of the chapter. To play another chapter, choose the file again.
- **Checks:** the server refuses a case unless its quotations appear word for word in the chapter. The arguments and feedback are AI-written and can be wrong.
- **Limits:** chapters over 12,000 characters are split into parts. Scanned PDFs without text and copy-protected EPUBs cannot be read.
- **Privacy:** cases are private to one browser and expire after 90 days of inactivity. To delete one, open it and choose **Saved progress**.

This needs `SARVAM_API_KEY` and either Neon or a single local server. The form is hidden in the stateless preview and in any Vercel deployment without `DATABASE_URL`.

## Run locally

Use Node.js 22.12 or newer and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The home page introduces the game, and **Start game** opens the case list. Both Frankenstein cases and the Hindi case work without credentials. The Next.js server saves progress in the ignored `.bookcourt` directory. It deletes expired saves when it starts and then once an hour. Use this mode with a single local server.

## Run the checks

```sh
npm run edition
npm run check
npm test
npm run build
npm run test:e2e
```

The browser tests use Chrome. They build the app and serve it on ports 3100 and 3101 without your credentials, so they never call Sarvam or your database. The second server has a placeholder key, which the voice and upload tests need. Set `TEST_URL` to run against a deployment instead. If that deployment has `SARVAM_API_KEY` set, use a test environment, because objections and AI match turns are then sent to Sarvam.

`npm test` skips the database tests unless `TEST_DATABASE_URL` points to PostgreSQL on this computer. They empty its tables, so give them a database of their own:

```sh
docker run --rm -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres postgres:16
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm test
```

GitHub Actions checks types and voice clips and runs the unit, database and browser tests on each pull request and on `main`.

The edition script verifies the checksum of [Project Gutenberg eBook 84](https://www.gutenberg.org/ebooks/84), indexes the four letters and 24 chapters and extracts four exhibits. See the [edition manifest](content/books/frankenstein/pg84/edition.json) for anchors and the [Gutenberg license](https://www.gutenberg.org/policy/license.html) for redistribution terms. The source copy retains its license.

The two passages in the Hindi case come from the public-domain collection *Saptasaroj* on [Hindi Wikisource](https://hi.wikisource.org/wiki/सप्तसरोज/नमक_का_दारोगा) and were checked against its page scans. The wording is unchanged and the spacing is modern. See the [edition file](content/books/namak-ka-daroga/edition.json).

## Configure storage

Copy the variables you need from [.env.example](.env.example) into a private environment. Keep credentials server-side.

- For Neon, follow the steps below. They apply the [migrations](migrations) in order and set `DATABASE_URL`. The server hashes an anonymous cookie to look up progress. A write succeeds only if the case, reader and expected version match the stored row. Inactive trials expire after 90 days.
- For a stateless preview, set `BOOKCOURT_PREVIEW_KEY` to a random 32-byte value encoded in hexadecimal. With no database configured, the preview stores a separate encrypted HttpOnly cookie per case. Use one tab per case. Concurrent writes can overwrite one another. Clearing browser data deletes the progress, and restoring old data brings back old progress. Use Neon for shared deployments that need atomic writes.

Join codes need storage that both players can reach. They work with Neon or with a single local server. The app hides them in the stateless preview and in any Vercel deployment without `DATABASE_URL`. Production cookies require HTTPS, so two devices cannot join over plain HTTP.

### Set up Neon on Vercel

1. From the linked project, run `npx vercel integration add neon --environment production --no-env-pull`. If asked for a credential type, choose static. Set no variable prefix, so the name stays `DATABASE_URL`.
2. Open the database with `npx vercel integration open neon`. In its SQL editor, run all of [001_trial_progress.sql](migrations/001_trial_progress.sql), then all of [002_match_rooms.sql](migrations/002_match_rooms.sql). Both are safe to run twice. Do this before deploying, because the app does not create its own tables.
3. Run `npx vercel deploy --prod`. New variables only reach new deployments.
4. Start a trial on the site, then run `SELECT case_id, version FROM trial_progress;`. A row means Neon is in use.

`DATABASE_URL` takes priority over `BOOKCOURT_PREVIEW_KEY`. Trials saved in preview cookies are not copied, so those readers start again. To use Neon locally, put a connection string for a separate branch in `.env.local`. `vercel env pull` rewrites that file, so keep a copy of keys that exist only there.

## Configure Sarvam

In a solo trial, the lawyers' arguments and replies are scripted. The witness quotes the edition. When the reader asks for a suggestion, the server sends only the current claim, the permitted excerpt and the typed objection to Sarvam 105B. If the response passes validation, the app suggests its reason to the reader. Only the reader's selected word and confirmed reason decide the objection.

When a reader adds a book, the server sends the title, author and chosen chapter to Sarvam 105B.

In a two-player match, the server sends the opening excerpts and both sides' arguments to Sarvam 105B. It never sends human judges' votes.

Readers can choose **Speak** instead of typing an objection, a ruling, a match argument or a vote. The server sends the recording, up to 30 seconds, to Sarvam's Saaras v4 speech-to-text and does not store it. The transcript is added to the text box, where the reader can edit it before submitting. Browsers allow the microphone only over HTTPS or on localhost.

Without `SARVAM_API_KEY`, the **Speak** button is hidden and suggestions use a small keyword list. If the service fails, readers can still choose a reason themselves. To enable live suggestions, set the key in the server environment.

Three limits protect your Sarvam credits. Change them at the top of [session.ts](lib/server/session.ts).

- Each reader can make 10 requests a minute.
- Each network address can make 100 requests in 24 hours. People on one school or office network share this, so raise it before a class or event. The server stores only a hash of the address and stops using it after 24 hours.
- The whole site can make 500 requests in 24 hours. Without `DATABASE_URL` on Vercel, each server instance counts separately, so this is not a firm limit there.

At a daily limit, matches use the built-in fallbacks. Suggestions, **Speak** and new uploads stop until the window resets. The server logs every failed Sarvam request as `Sarvam chat failed` or `Sarvam speech failed` with the reason, and never logs what readers wrote.

Run `npm run voices -- --dry-run` to check each WAV and compare its saved hash with the current line and voice settings. The command lists any missing or outdated clips and exits with an error if any need regeneration. It needs no API key and spends no Sarvam credits.

To generate clips, export the key in the shell and run `npm run voices`. This spends Sarvam credits on one classification and the missing or changed Bulbul v4 Flash clips. Review the voices before deploying. The script stores WAV files under `content/voices`. The API serves only lines in the current hearing. Captions work without any generated files.

## Scope

Frankenstein has two edited cases and *Namak ka Daroga* has one. Uploaded books play alone, with one hearing per case and no audio. The schedule tests cover additional reading arrangements. Full-book reading, more edited titles, revision migration and reader pilot results are pending.

Created in [T3 Code](https://t3.codes).
