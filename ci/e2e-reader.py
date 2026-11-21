"""Document reader E2E: full-page fit, fit switching, gestures after zoom,
finger-following page turns, and immersive reading themes.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-reader.py
"""
import os
from playwright.sync_api import sync_playwright
from seed_helpers import ensure_test_assets, seed_test_library

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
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
    browser = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"])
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
    pg.wait_for_timeout(1200)
    check(pg.get_by_role("button", name="Close reader").count() > 0, "PDF opens in the in-app reader")

    canvas = pg.locator("canvas[aria-label='Page 1']")
    check(canvas.count() > 0, "first page is rendered")
    if canvas.count() == 0:
        browser.close()
        raise SystemExit(1)
    bounds = canvas.first.bounding_box()
    check(bool(bounds) and bounds["width"] <= 404, "page width fits the phone viewport")
    check(bool(bounds) and bounds["height"] <= 700, "whole page height fits the phone viewport")
    check(pg.get_by_role("button", name="Currently page fit. Switch fit mode.").count() > 0,
          "full-page fit is the default")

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

    box = canvas.first.bounding_box() or {"x": 0, "y": 0, "width": 420, "height": 700}
    y = max(180, min(740, box["y"] + box["height"] / 2))
    pg.mouse.move(405, y)
    pg.mouse.down()
    pg.mouse.move(320, y, steps=3)
    pg.mouse.move(150, y, steps=8)
    drag_style = ""
    if pg.locator("[data-reader-turn='true']").count():
        drag_style = pg.locator("[data-reader-turn='true']").first.get_attribute("style") or ""
    check("rotateY" in drag_style and "transition: none" in drag_style,
          "page rotation follows the finger during a drag")
    pg.mouse.up()
    pg.wait_for_timeout(800)
    check("2 / 2" in pg.locator("footer").inner_text(), "edge swipe still turns pages after zooming")

    print("\n== reader: immersive reading theme ==")
    pg.get_by_role("button", name="Page style").first.click()
    pg.wait_for_timeout(300)
    dialog = pg.get_by_role("dialog", name="Page style")
    check(dialog.count() > 0, "page style panel opens")
    if dialog.count():
        dialog.get_by_role("button", name="Reading view").click()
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
    check(pg.get_by_role("button", name="Switch to page view").count() > 0,
          "reading view can return to the original page")
    stored = pg.evaluate("() => window.localStorage.getItem('og.readerPreferences') || ''")
    check("\"viewMode\":\"reading\"" in stored and "\"themeId\":\"ancient\"" in stored,
          "reading view and theme persist")

    check(not errors, "no page errors")
    passed = sum(results)
    total = len(results)
    print(f"\nRESULT {passed}/{total} checks passed")
    browser.close()
    if passed != total:
        raise SystemExit(1)
