# BookCourt trials

Readers challenge an argument and rule on one or two scenes.

## Sub-features

- The featured trial supports a provisional ruling, pause, recall and final judgment.
- The short trial saves one ruling and has independent replay.
- The Hindi trial, *Namak ka Daroga*, is a single hearing for one player, with Hindi voices. Its content is Hindi and its buttons are English.
- Back controls return to earlier steps of the current hearing and keep pins, objections, answers and drafts.
- **Speak** adds a transcript to the objection, ruling, match argument or vote. Run `npm run test:e2e -- voice`, which uses Chrome's fake microphone and a mocked transcript. The button is hidden without `SARVAM_API_KEY`.

## How to get to it (user POV)

Go to the root for the introduction and tutorial. Choose **Start game** or **Browse cases** for all three trials.

## Driving it with Playwright

Preconditions: Install dependencies with `npm ci` and have Chrome available.

- **Run both trials.** Use `npm run test:e2e`. It builds the app, serves it on ports 3100 and 3101 without your credentials and uses isolated contexts. Confirm both verdicts survive refresh and the short replay leaves the other trial intact.
- **Check access.** The same suite checks that locked audio and stale or cross-origin actions fail.
- **Review failures.** Inspect the trace and screenshot in `test-results` before rerunning. Playwright closes its own browser and server.

## Gotchas

Stop any server on ports 3100 and 3101 first, because the suite does not reuse one. `TEST_URL` overrides the local servers, and a deployment with a provider may charge for live objections.
