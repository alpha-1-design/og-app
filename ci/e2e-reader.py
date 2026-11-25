"""Document reader E2E: full-page fit, fit switching, gestures after zoom,
finger-following page turns, and immersive reading themes.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-reader.py
"""
import os
from playwright.sync_api import sync_playwright
from seed_helpers import ensure_test_assets, seed_test_library

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASS = "correct horse battery staple"

# The PDF is a browser-test fixture, never shipped as demo data in the app.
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

    seed_test_library(pg)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1000)
    passphrase = pg.locator("input[placeholder='Passphrase']")
    if passphrase.count():
        passphrase.fill(PASS)
        pg.get_by_role("button", name="Unlock").click()
        pg.wait_for_timeout(800)

    print("\n== reader: full-page fit ==")
    vnav(pg).get_by_role("button", name="Files", exact=True).first.click()
    pg.wait_for_timeout(600)
    fixture = pg.get_by_role("button", name="Reader Fixture, Document")
    check(fixture.count() > 0, "PDF fixture is available in Files")
    if fixture.count() == 0:
        browser.close()
        raise SystemExit(1)
    fixture.first.click()
    try:
        pg.get_by_role("button", name="Close reader").first.wait_for(state="attached", timeout=15000)
    except Exception:
        pass
    check(pg.get_by_role("button", name="Close reader").count() > 0, "PDF opens in the in-app reader")

    canvas = pg.locator("canvas[aria-label='Page 1']")
    try:
        canvas.first.wait_for(state="attached", timeout=15000)
    except Exception:
        pass
    check(canvas.count() > 0, "first page is rendered")
    if canvas.count() == 0:
        browser.close()
        raise SystemExit(1)
    bounds = canvas.first.bounding_box()
    check(bool(bounds) and bounds["width"] <= 404, "page width fits the phone viewport")
    check(bool(bounds) and bounds["height"] <= 700, "whole page height fits the phone viewport")
    check(pg.get_by_role("button", name="Currently page fit. Switch fit mode.").count() > 0,
          "full-page fit is the default")

    viewport_width = pg.evaluate("() => window.innerWidth")
    viewport_height = pg.evaluate("() => window.innerHeight")
    for control in ["Close reader", "Page style", "Zoom in", "Currently page fit. Switch fit mode."]:
        box = pg.get_by_role("button", name=control).first.bounding_box()
        check(bool(box) and box["x"] >= -1 and box["x"] + box["width"] <= viewport_width + 1,
              f"{control} stays inside the viewport")

    check(pg.get_by_role("button", name="Read page aloud").count() > 0,
          "read-aloud control is present and clearly labelled")
    mic = pg.get_by_role("button", name="Record voice note")
    check(mic.count() > 0, "reader has a working mic entry point")
    if mic.count():
        mic_box = mic.first.bounding_box()
        check(bool(mic_box) and mic_box["x"] >= -1 and mic_box["x"] + mic_box["width"] <= viewport_width + 1,
              "mic button stays inside the phone viewport")
        mic.first.click()
        pg.wait_for_timeout(350)
        voice = pg.get_by_role("dialog", name="Voice note")
        check(voice.count() > 0, "mic opens the voice-note sheet")
        if voice.count():
            voice_text = voice.first.inner_text()
            check("Saved in Notes" in voice_text or "saved in Notes" in voice_text
                  or "linked to page" in voice_text,
                  "voice-note sheet explains where the recording goes")
            check(voice.first.get_by_role("button", name="Record voice note").count() > 0,
                  "voice-note sheet exposes a real record action")
            voice.first.get_by_role("button", name="Close voice note").click()
            pg.wait_for_timeout(250)

    fit_button = pg.get_by_role("button", name="Currently page fit. Switch fit mode.")
    if fit_button.count():
        fit_button.first.click()
        pg.wait_for_timeout(300)
        check(pg.get_by_role("button", name="Currently width fit. Switch fit mode.").count() > 0,
              "fit control switches to width fit")
        pg.get_by_role("button", name="Currently width fit. Switch fit mode.").first.click()
        pg.wait_for_timeout(300)
        check(pg.get_by_role("button", name="Currently page fit. Switch fit mode.").count() > 0,
              "fit control switches back to full-page fit")

    print("\n== reader: gestures after zoom ==")
    for _ in range(2):
        pg.get_by_role("button", name="Zoom in").first.click()
    pg.wait_for_timeout(500)
    check("%" in pg.locator("footer").inner_text(), "zoom level is shown after scaling")

    box = canvas.first.bounding_box() or {"x": 0, "y": 0, "width": viewport_width, "height": 700}
    y = max(140, min(viewport_height - 60, box["y"] + box["height"] / 2))
    start_x = viewport_width - 12
    mid_x = max(viewport_width / 2, start_x - 85)
    end_x = max(12, start_x - 255)
    pg.mouse.move(start_x, y)
    pg.mouse.down()
    pg.mouse.move(mid_x, y, steps=3)
    pg.mouse.move(end_x, y, steps=8)
    drag_style = ""
    if pg.locator("[data-reader-turn='true']").count():
        drag_style = pg.locator("[data-reader-turn='true']").first.get_attribute("style") or ""
    check("rotateY" in drag_style and "transition: none" in drag_style,
          "page rotation follows the finger during a drag")
    pg.mouse.up()
    pg.wait_for_timeout(800)
    footer_text = pg.locator("footer").inner_text()
    check("2 / 3" in footer_text, "edge swipe still turns pages after zooming")
    check("left" in footer_text, "reading pace produces a human time-left estimate")

    print("\n== reader: contents, bookmarks and scrubber ==")
    pg.get_by_role("button", name="Reset zoom to fit").first.click()
    pg.wait_for_timeout(400)
    pg.get_by_role("button", name="Navigate book").first.click()
    pg.wait_for_timeout(300)
    nav = pg.locator("aside").filter(has_text="Navigate").first
    check(nav.count() > 0, "navigation panel opens")
    check("The Quiet Middle" in nav.inner_text(), "PDF outline becomes a table of contents")
    nav.get_by_text("The Quiet Middle").click()
    pg.wait_for_timeout(800)
    check("2 / 3" in pg.locator("footer").inner_text(), "outline jumps to its page")

    pg.get_by_role("button", name="Bookmark this page").first.click()
    pg.wait_for_timeout(300)
    pg.get_by_role("button", name="Navigate book").first.click()
    pg.get_by_role("button", name="Bookmarks (1)").click()
    pg.wait_for_timeout(250)
    check("Page 2" in pg.locator("aside").filter(has_text="Navigate").inner_text(),
          "bookmark is retrievable from the navigation panel")
    pg.get_by_role("button", name="Close navigation").click()
    pg.wait_for_timeout(200)

    slider = pg.locator("input[aria-label='Reading position']")
    check(slider.count() > 0, "page scrubber is present")
    if slider.count():
        slider.first.focus()
        pg.keyboard.press("End")
        pg.wait_for_timeout(700)
        check("3 / 3" in pg.locator("footer").inner_text(), "scrubber jumps to the chosen page")

    print("\n== reader: immersive reading theme ==")
    pg.get_by_role("button", name="Page style").first.click()
    pg.wait_for_timeout(300)
    dialog = pg.get_by_role("dialog", name="Page style")
    check(dialog.count() > 0, "page style panel opens")
    if dialog.count():
        mono_box = dialog.locator("button").filter(has_text="Mono").first.bounding_box()
        check(bool(mono_box) and mono_box["x"] + mono_box["width"] <= viewport_width + 1,
              "Mono typeface stays inside the page-style sheet")
        dialog.get_by_role("button", name="Reading", exact=True).click()
        dialog.locator("button[title='Papyrus and old ink']").click()
        pg.wait_for_timeout(300)
        check(dialog.locator("button[title='Papyrus and old ink']").get_attribute("aria-pressed") == "true",
              "ancient papyrus theme is selected")
        pg.get_by_role("button", name="Close page style").click()
        pg.wait_for_timeout(700)

    text_font = pg.evaluate("""() => {
      const node = [...document.querySelectorAll('p')].find((p) => p.textContent.includes('reader should fit'));
      return node ? getComputedStyle(node).fontFamily : '';
    }""")
    check("Palatino" in text_font, f"reading view applies the ancient typeface ({text_font[:38]})")
    check(pg.get_by_role("button", name="Switch to continuous view").count() > 0,
          "reading view can advance to continuous mode")
    stored = pg.evaluate("() => window.localStorage.getItem('og.readerPreferences') || ''")
    check("\"viewMode\":\"reading\"" in stored and "\"themeId\":\"ancient\"" in stored,
          "reading view and theme persist")

    print("\n== reader: highlights and continuous stream ==")
    paragraph = pg.locator("p").filter(has_text="reader should fit").first
    if paragraph.count():
        rect = paragraph.bounding_box()
        if rect:
            y = rect["y"] + min(12, rect["height"] / 2)
            pg.mouse.move(rect["x"] + 4, y)
            pg.mouse.down()
            pg.mouse.move(rect["x"] + min(220, rect["width"] - 8), y, steps=10)
            pg.mouse.up()
            pg.wait_for_timeout(300)
            check(pg.get_by_role("toolbar", name="Highlight selection").count() > 0,
                  "selecting text offers a highlight action")
            if pg.get_by_role("button", name="Highlight in gold").count():
                pg.get_by_role("button", name="Highlight in gold").first.click()
                pg.wait_for_timeout(300)
                pg.get_by_role("button", name="Navigate book").first.click()
                pg.get_by_role("button", name="Notes (1)").click()
                pg.wait_for_timeout(250)
                check("gold" in pg.locator("aside").filter(has_text="Navigate").inner_text(),
                      "coloured highlight is retrievable with its excerpt")
                pg.get_by_role("button", name="Close navigation").click()

    pg.get_by_role("button", name="Page style").first.click()
    pg.wait_for_timeout(250)
    dialog = pg.get_by_role("dialog", name="Page style")
    if dialog.count():
        dialog.get_by_role("button", name="Stream", exact=True).click()
        pg.get_by_role("button", name="Close page style").click()
    pg.wait_for_timeout(1200)
    check(pg.locator("[data-reader-page='3']").count() > 0, "continuous mode streams multiple pages")
    check(pg.locator("canvas").count() == 0, "continuous mode replaces canvas pages with reflowed text")

    check(not errors, "no page errors")
    passed = sum(results)
    total = len(results)
    print(f"\nRESULT {passed}/{total} checks passed")
    browser.close()
    if passed != total:
        raise SystemExit(1)
