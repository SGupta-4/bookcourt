# Project identity

Readers opening the README can identify the project by its title and SH icon.

## Sub-features

- `identity-title` displays the project name as a level-one heading.
- `identity-icon` renders the local icon at 64 by 64 pixels.

## How to get to it (user POV)

Open the rendered README at the repository root.

## Driving it with Playwright

Preconditions: The doctor succeeds with the checkout's README and assets.

- **Open the README.** Run `uv run --script .cursor/skills/verify-sarvam/readme.py`.
  Find the level-one heading `BookCourt` in `readme.aria.txt`.
- **Inspect the icon.** Check `readme.png` for the white SH on a purple
  rounded square above the heading. The helper verifies decoding and dimensions.

## Gotchas

The icon has empty alt text and is absent from the accessibility tree.
Image dimensions alone cannot establish that the artwork is correct.
