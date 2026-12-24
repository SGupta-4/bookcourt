---
name: verify-sarvam-icon
description: "Use when the sarvam_hackethon SVG viewBox, background rectangle or scaling changes to prove centering and containment at every positive viewport size."
---

# Verify the icon geometry

The background rectangle must stay centered and wholly inside the viewport.
A change in its size or origin can shift the mark or cut off an edge when the
icon is embedded at another size.

## Run

From the project root with uv installed, run

```sh
uv run --script .cursor/skills/verify-sarvam-icon/prove.py
```

uv supplies Python 3.12 and Z3 4.15.4.0. Z3 uses exact linear real arithmetic
to check both scaling directions without sampling a list of screen sizes.

## Coverage and assumptions

Last checked against commit `10e068d459815e36358e5895138049072b6aca27`.
The only covered source is [assets/icon.svg](../../../assets/icon.svg).

- In [prove.py](prove.py), `geometry()` reads the actual root viewBox and
  the first rectangle's x, y, width and height. Missing x and y default to zero.
- `prove()` models SVG's default `xMidYMid meet`. Use the smaller of the two
  viewport-to-viewBox ratios as the scale and split the spare space evenly.
  It asks whether any positive real width and height place an edge outside
  the viewport or make the opposite margins unequal.
- The proof covers the bounding box in SVG coordinates for a standalone
  image with no external styling or transforms. It excludes text, corner
  shape, colors, pixel rounding, rendering engines and parent layout.
  Use `/verify-sarvam` for the actual README rendering.

## Read the result

- **PASS** means no counterexample exists within those assumptions.
- **FAIL** prints a viewport and the mapped left, top, right and bottom edges.
  Compare the first two to zero and the last two to the viewport dimensions.
  Compare opposite margins for centering. Check the SVG and mapping before
  reporting the finding. Retain the counterexample if the model matches the file.
- **Error or inconclusive** means there is no proof. Inspect unsupported
  markup, units or scaling rules before extending the model. Do not remove a
  constraint just to get a pass.

## Recheck after a change

Run `git diff 10e068d459815e36358e5895138049072b6aca27 -- assets/icon.svg`.
Review changed geometry and assumptions against the SVG. Update the model
for intended changes and confirm any revised property with the maintainer.

For a negative control, copy the helper and SVG into a temporary directory
with the same relative paths. In that copy change only the rectangle width
from 64 to 65. Run the command there and require a counterexample. At 64 by 64
the right edge now reaches 65. Width 62 instead leaves a two-unit gap on
the right and none on the left. Delete the scratch copy and rerun on the
original. Advance both commit references only after checking the new committed
source, the failing control and the restored result.

Use `/maintain-formal-verification-skill` if changes have outpaced this model.
