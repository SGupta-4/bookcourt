---
name: verify-sarvam
description: "Use after editing BookCourt to verify both trials, the README and the project icon in Chrome."
---

# Verify the project README

Start with the [feature map](features/README.md). For the live application, follow the [trial checks](features/trials.md).
This skill covers the local CommonMark rendering with embedded HTML. Hosting sites
and IDEs can apply different styling or sanitization.

## Launch

From the repository root with uv and Google Chrome installed, run the doctor
first. Both commands start a private headless browser, render the working tree
and close it on exit. uv supplies Python 3.12 and the inline dependencies on
first use. No server, credentials, seed data or open tabs are required.

## Doctor

```sh
uv run --script .cursor/skills/verify-sarvam/readme.py --doctor
```

Expect `Ready:` with a Chrome version, the heading, image dimensions and link.
This checks the rendered page without clicking or writing evidence. If it fails,
check Chrome availability, the README markup and the case of the asset path.

## Drive

```sh
uv run --script .cursor/skills/verify-sarvam/readme.py
```

The helper repeats readiness checks, records the page, clicks the visible
`T3 Code` link by accessible name and checks the browser's attempted navigation.
Playwright serves the rendered Markdown and actual SVG bytes at a private
in-memory origin. It blocks other requests, including the credit destination.
The expected navigation failure demonstrates interception. A pass confirms
the URL only. It says nothing about the external site's availability.

## Evidence

Open the directory printed after `Evidence:` under the system temp directory.
Review `readme.png` for the SH mark and layout, `readme.aria.txt` for the
heading and link, and `actions.txt` for the open and click results. Require
exit code 0 and all three files. Report missing prerequisites or failed actions
with the command and error. Never count a skipped action as a pass.

For new journeys, exercise the visible entry points, capture actions and
outcomes and independently check any persistent changes. Intercept only
external boundaries and record what was skipped.

## Cleanup

The helper closes its own Chrome instance even on failure. Parallel runs have
separate profiles and evidence directories. Keep the evidence after teardown.
Copy it out of temporary storage for long-term retention.

## Helpers

[readme.py](readme.py) implements both README commands. Use
`/maintain-verification-skill` to keep the map in sync with the app.
