#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["z3-solver==4.15.4.0"]
# ///
"""Prove the SVG background fits and is centered for all positive viewport sizes."""

import re
from pathlib import Path
from xml.etree import ElementTree as ET

from z3 import If, Or, RealVal, Reals, Solver, unsat, sat

ICON = Path(__file__).resolve().parents[3] / "assets/icon.svg"
SVG = "{http://www.w3.org/2000/svg}"


def number(value):
    if not re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", value):
        raise ValueError(f"Expected a unitless decimal, got {value!r}")
    return RealVal(value)


def geometry():
    source = ICON.read_text(encoding="utf-8")
    root = ET.fromstring(source)
    # Reject changes that could invalidate the default xMidYMid meet mapping.
    if (root.tag != SVG + "svg" or set(root.attrib) != {"viewBox"}
            or [child.tag for child in root] != [SVG + "rect", SVG + "text"]
            or len(root[0]) or len(root[1]) or "<?xml-stylesheet" in source
            or set(root[0].attrib) - {"x", "y", "width", "height", "rx", "ry", "fill"}):
        raise ValueError("SVG structure or attributes changed. Review the geometry model.")
    vx, vy, vw, vh = map(number, root.attrib["viewBox"].split())
    rect = root[0].attrib
    x, y = number(rect.get("x", "0")), number(rect.get("y", "0"))
    w, h = number(rect["width"]), number(rect["height"])
    for length in (vw, vh, w, h):
        if length.as_fraction() <= 0:
            raise ValueError("viewBox and rectangle sizes must be positive")
    return vx, vy, vw, vh, x, y, w, h


def prove():
    vx, vy, vw, vh, x, y, w, h = geometry()
    width, height = Reals("width height")
    scale = If(width / vw <= height / vh, width / vw, height / vh)
    left = (width - vw * scale) / 2 + (x - vx) * scale
    top = (height - vh * scale) / 2 + (y - vy) * scale
    right, bottom = left + w * scale, top + h * scale

    solver = Solver()
    solver.add(width > 0, height > 0)
    solver.add(Or(left < 0, top < 0, right > width, bottom > height,
                  left + right != width, top + bottom != height))
    result = solver.check()
    if result == unsat:
        print("PASS: centered, unclipped rectangle for all positive viewport sizes")
        return
    if result != sat:
        raise SystemExit(f"Inconclusive: {solver.reason_unknown()}")
    model = solver.model()
    size = [model.eval(v) for v in (width, height)]
    edges = [model.eval(v) for v in (left, top, right, bottom)]
    raise SystemExit(f"FAIL: viewport {size}, rectangle [left, top, right, bottom] = {edges}")


if __name__ == "__main__":
    prove()
