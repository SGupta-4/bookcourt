# Project credit

Readers can follow the T3 Code credit from the project introduction.

## Sub-features

- `credit-link` exposes a link named T3 Code.
- `credit-navigation` targets the T3 Code homepage.

## How to get to it (user POV)

Open the README and click **T3 Code** in the “Created in” sentence.

## Driving it with Playwright

Preconditions: The doctor finds the link in the rendered README.

- **Locate the link.** Run `uv run --script .cursor/skills/verify-sarvam/readme.py`.
  Confirm the accessible link in `readme.aria.txt`.
- **Follow the credit.** The same run clicks the link. Check `actions.txt`
  for an intercepted navigation to `https://t3.codes/` and require a passing exit.

## Gotchas

Chrome adds a trailing slash to the bare origin. The helper blocks the
navigation before transmission, so there is no destination page to inspect.
