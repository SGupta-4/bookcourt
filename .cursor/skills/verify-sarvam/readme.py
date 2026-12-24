#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["markdown-it-py==4.0.0", "playwright==1.60.0"]
# ///
"""Exercise the checkout's README in an isolated Chrome profile."""

import argparse
import tempfile
from pathlib import Path

from markdown_it import MarkdownIt
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[3]
PAGE = "https://readme.invalid/README.md"
ICON = "https://readme.invalid/assets/icon.svg"
CREDIT = "https://t3.codes/"


def run(doctor):
    html = MarkdownIt("commonmark", {"html": True}).render(
        (ROOT / "README.md").read_text(encoding="utf-8")
    )
    svg = (ROOT / "assets/icon.svg").read_bytes()
    actions = []
    blocked = []

    def serve(route):
        url = route.request.url
        if url == PAGE:
            route.fulfill(body=html, content_type="text/html; charset=utf-8")
        elif url == ICON:
            route.fulfill(body=svg, content_type="image/svg+xml")
        else:
            blocked.append(url)
            route.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        try:
            context = browser.new_context(java_script_enabled=False, service_workers="block")
            context.route("**/*", serve)
            page = context.new_page()
            page.set_default_timeout(5000)
            page.goto(PAGE)
            expect(page.get_by_role("heading", level=1, name="BookCourt", exact=True)).to_be_visible()
            icon = page.locator('img[src="assets/icon.svg"]')
            expect(icon).to_be_visible()
            expect(icon).to_have_js_property("complete", True)
            if not icon.evaluate("img => img.naturalWidth > 0 && img.width === 64 && img.height === 64"):
                raise RuntimeError("Expected a decoded 64 × 64 README icon")
            link = page.get_by_role("link", name="T3 Code", exact=True)
            expect(link).to_be_visible()
            if blocked:
                raise RuntimeError(f"Unexpected requests on load: {blocked}")
            actions.append(f"Open README.md in Chrome {browser.version} -> BookCourt, 64 x 64 icon, T3 Code link")
            if doctor:
                print("Ready:", actions[0])
                return

            proof = Path(tempfile.mkdtemp(prefix="sarvam-readme-"))
            print("Evidence:", proof)
            page.screenshot(path=proof / "readme.png", full_page=True)
            (proof / "readme.aria.txt").write_text(page.locator("body").aria_snapshot(), encoding="utf-8")
            with page.expect_event("requestfailed", predicate=lambda r: r.is_navigation_request()) as nav:
                link.click(no_wait_after=True)
            actions.append(f"Click T3 Code -> intercepted {nav.value.url} before sending")
            (proof / "actions.txt").write_text("\n".join(actions) + "\n", encoding="utf-8")
            if nav.value.url != CREDIT or blocked != [CREDIT]:
                raise RuntimeError(f"Expected only {CREDIT}, got {blocked}")
        finally:
            browser.close()
    for name in ("readme.png", "readme.aria.txt", "actions.txt"):
        if not (proof / name).stat().st_size:
            raise RuntimeError(f"Empty evidence: {name}")
    print("PASS: README and credit navigation")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--doctor", action="store_true", help="Check readiness without clicking or recording")
    run(parser.parse_args().doctor)
