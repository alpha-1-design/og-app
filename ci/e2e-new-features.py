"""E2E for the newest OG surfaces: bundled web audio, sticky notes,
Files copy cleanup, and the simplified sketch flow.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-new-features.py
"""
import os
import sys
from playwright.sync_api import sync_playwright
from seed_helpers import ensure_test_assets, seed_test_library

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASS = "correct horse battery staple"

# Test media is copied into the built app only for browser checks.
ensure_test_assets()

results = []
def check(cond, label):
    ok = bool(cond)
    results.append(ok)
    print(("  ok  " if ok else " FAIL ") + label)

def vnav(pg):
    for node in pg.locator("nav[aria-label='Primary navigation']").all():
        if node.is_visible():
            return node
    restore = pg.get_by_role("button", name="Show navigation")
    if restore.count() and restore.first.is_visible():
        restore.first.click()
        pg.wait_for_timeout(200)
    for node in pg.locator("nav[aria-label='Primary navigation']").all():
        if node.is_visible():
            return node
    return pg.locator("nav[aria-label='Primary navigation']").last

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"] + EXTRA_ARGS)
    pg = browser.new_page(viewport={"width": 420, "height": 860})
    errors = []
    pg.on("pageerror", lambda err: errors.append(str(err)))

    pg.goto(URL, wait_until="load")
    pg.wait_for_timeout(700)
    pg.get_by_role("button", name="Get started").click()
    pg.get_by_placeholder("At least 8 characters").fill(PASS)
    pg.get_by_placeholder("Type it again").fill(PASS)
    pg.get_by_role("button", name="Create library").click()
    pg.wait_for_timeout(500)
    not_now = pg.get_by_role("button", name="Not now")
    if not_now.count() and not_now.first.is_visible():
        not_now.first.click()
    pg.wait_for_timeout(700)

    print("\n== clean browser library ==")
    vnav(pg).get_by_role("button", name="Music", exact=True).first.click()
    pg.wait_for_timeout(600)
    check("Midnight Loop" not in pg.locator("body").inner_text(),
          "a fresh library ships with no demo track")

    # Insert test media directly into IndexedDB, then reload so the store picks it up.
    seed_test_library(pg)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(900)
    passphrase = pg.locator("input[placeholder='Passphrase']")
    if passphrase.count():
        passphrase.fill(PASS)
        pg.get_by_role("button", name="Unlock").click()
        pg.wait_for_timeout(800)
    pg.wait_for_timeout(500)

    print("\n== browser playback with test fixture ==")
    vnav(pg).get_by_role("button", name="Music", exact=True).first.click()
    pg.wait_for_timeout(900)
    body = pg.locator("body").inner_text()
    check("Midnight Loop" in body, "test fixture is available to browser tests")
    play = pg.get_by_role("button", name="Play Midnight Loop")
    check(play.count() > 0, "web playback action is available")
    if play.count():
        play.first.click()
        pg.wait_for_timeout(1400)
        check(pg.get_by_role("button", name="Open now playing: Midnight Loop").count() > 0,
              "player bar appears after tapping play")
        pg.get_by_role("button", name="Open now playing: Midnight Loop").first.click()
        pg.wait_for_timeout(1800)
        try:
            pg.wait_for_function(
                """() => {
                    const seek = document.querySelector("input[aria-label='Seek']");
                    return seek && Number(seek.value) > 300;
                }""",
                timeout=8000,
            )
        except Exception:
            pass
        seek = pg.get_by_label("Seek")
        duration = float(seek.get_attribute("max") or 0)
        position = float(seek.input_value() or 0)
        check(duration > 30_000, f"audio metadata loaded (duration={duration:.0f}ms)")
        check(position > 300, f"web audio is actually advancing (position={position:.0f}ms)")
        pg.get_by_role("button", name="Collapse player").first.click()
        pg.wait_for_selector("[data-player-sheet]", state="detached", timeout=4000)

    print("\n== sticky notes ==")
    vnav(pg).get_by_role("button", name="Home", exact=True).first.click()
    pg.wait_for_timeout(400)
    open_sticky = pg.get_by_role("button", name="Open sticky notes")
    check(open_sticky.count() > 0, "sticky notes has a clear entry point")
    open_sticky.last.click()
    pg.wait_for_timeout(300)
    dialog = pg.get_by_role("dialog")
    check(dialog.count() > 0, "sticky notes board opens")
    composer = pg.get_by_label("Sticky note text")
    check(composer.count() > 0, "sticky composer is present")
    if composer.count():
        composer.first.fill("Call Sam tomorrow at 9 #work")
        pg.wait_for_timeout(200)
        check("Reminder" in dialog.first.inner_text(), "smart filing detects a reminder")
        check("#work" in dialog.first.inner_text(), "hashtags are picked up automatically")
        pg.get_by_role("button", name="Pin it").first.click()
        pg.wait_for_timeout(500)
        check("Call Sam tomorrow at 9" in dialog.first.inner_text(), "saved sticky appears on the board")
    pg.get_by_role("button", name="Close sticky notes").first.click()
    pg.wait_for_timeout(400)
    check("Sticky board" in pg.locator("body").inner_text(), "sticky board is surfaced on Home")

    print("\n== files copy cleanup ==")
    vnav(pg).get_by_role("button", name="Files", exact=True).first.click()
    pg.wait_for_timeout(500)
    files_text = pg.locator("body").inner_text()
    check("Read PDF" not in files_text, "manual Read PDF action is gone")
    check("On-device discovery requires" not in files_text, "stale discovery text is gone")
    check("Everything OG finds stays private" in files_text or "Private on this device" in files_text, "Files header uses calm, clear copy")

    print("\n== sketch flow ==")
    vnav(pg).get_by_role("button", name="Notes", exact=True).first.click()
    pg.wait_for_timeout(500)
    new_note = pg.get_by_role("button", name="New note")
    if new_note.count():
        new_note.first.click()
        pg.wait_for_timeout(400)
    add_sketch = pg.get_by_role("button", name="Add sketch")
    check(add_sketch.count() > 0, "sketch entry point is clearly named")
    if add_sketch.count():
        add_sketch.first.click()
        pg.wait_for_timeout(400)
        check(pg.get_by_role("button", name="Save sketch").count() > 0, "Done is now Save sketch")
        check(pg.get_by_role("button", name="Draw with pen").count() > 0, "Draw tool is labelled")
        check(pg.get_by_role("button", name="Erase strokes").count() > 0, "Erase tool is labelled")
        check(pg.locator("button[aria-label^='Smooth']").count() > 0, "Smooth action explains what it does")

        canvas = pg.locator("svg[role='application']")
        if canvas.count():
            box = canvas.first.bounding_box()
            if box:
                x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
                pg.mouse.move(x - 60, y - 20)
                pg.mouse.down()
                for step in range(1, 9):
                    pg.mouse.move(x - 60 + step * 15, y - 20 + (step % 2) * 10)
                pg.mouse.up()
                pg.wait_for_timeout(300)
                pg.locator("button[aria-label^='Smooth']").first.click()
                pg.wait_for_timeout(300)
                status = pg.get_by_role("status")
                status_texts = [s.inner_text() or "" for s in status.all()]
                check(any("Smoothed" in text or "smooth" in text.lower() for text in status_texts),
                      "Smooth visibly confirms what changed")
            erase = pg.get_by_role("button", name="Erase strokes").first
            erase.click()
            pg.wait_for_timeout(150)
            check(erase.get_attribute("aria-pressed") == "true", "tool buttons really toggle")
            pg.get_by_role("button", name="Draw with pen").first.click()

            pg.get_by_role("button", name="Save sketch").first.click()
            pg.wait_for_timeout(400)
            check(pg.locator("section[aria-label='Saved sketch']").count() > 0,
                  "saved sketch stays visible with an Edit action")

    print("\n== errors ==")
    check(not errors, "no page errors" + (": " + errors[0] if errors else ""))
    browser.close()

passed = sum(results)
total = len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed != total:
    sys.exit(1)
