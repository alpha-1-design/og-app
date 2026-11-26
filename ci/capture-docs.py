#!/usr/bin/env python3
"""Screenshots and motion-graphics stills from the real OG browser build.

Run after `npm run build`. Uses a 360x800 phone viewport at 2x so the files
keep the Tecno Spark 30C aspect ratio; nothing is stretched or re-framed.

    py -3.12 ci/capture-docs.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = os.environ.get(
    "OG_E2E_URL", (ROOT / "dist" / "index.html").as_uri()
)
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASSPHRASE = "correct horse battery staple"
SHOTS = ROOT / "docs" / "screenshots"
STILLS = ROOT / "docs" / "media" / "stills"

SEED_JS = """async () => {
  const now = Date.parse('2026-11-25T09:00:00Z');
  const day = 86400000;
  const url = name => new URL('samples/' + name, document.baseURI).href;
  const svg = (label, a, b) => 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop stop-color="' + a + '"/><stop offset="1" stop-color="' + b + '"/></linearGradient></defs>' +
    '<rect width="600" height="600" fill="url(#g)"/>' +
    '<circle cx="180" cy="170" r="110" fill="rgba(255,255,255,0.24)"/>' +
    '<path d="M0 430 L180 250 L330 410 L450 300 L600 450 L600 600 L0 600Z" fill="rgba(8,24,16,0.48)"/>' +
    '<text x="36" y="552" fill="rgba(255,255,255,0.82)" font-size="34" font-family="sans-serif">' + label + '</text>' +
    '</svg>');
  const typicalSize = {
    video: 180 * 1024 * 1024,
    audio: 4 * 1024 * 1024,
    image: 2 * 1024 * 1024,
    document: 260 * 1024,
    note: 3 * 1024,
  };
  const mk = (id, kind, title, extra = {}) => ({
    id, kind, title,
    mime: extra.mime || (kind === 'note' ? 'text/markdown' : 'application/octet-stream'),
    size: extra.size || typicalSize[kind] || 1024,
    blobKey: null,
    sourcePath: extra.file ? url(extra.file) : (extra.path || undefined),
    sourceDevice: 'This device',
    createdAt: now - (extra.day || 0) * day,
    modifiedAt: now - (extra.day || 0) * day,
    tags: extra.tags || [],
    collections: [],
    flags: { pinned: !!extra.pinned, hidden: false, vault: false },
    progress: extra.progress || undefined,
    metadata: extra.metadata || {},
  });
  const items = [
    mk('n-sunday', 'note', 'Sunday reset', {day: 0, pinned: true, tags: ['home', 'reset'],
      metadata: {body: 'Sunday reset\\nBack up the archive\\nSort the photos\\nCharge the headphones', sticky: true, stickyColor: '#f3df7f'}}),
    mk('n-og', 'note', 'OG launch checklist', {day: 1, tags: ['og'],
      metadata: {body: '# OG launch checklist\\n- [x] Icon locked\\n- [x] Video crash fixed\\n- [ ] Tester build\\n#og'}}),
    mk('n-coast', 'note', 'Coastline ideas', {day: 2, tags: ['ideas'],
      metadata: {body: '# Coastline ideas\\nLong walk at low tide. The light around 6pm is worth the trip.\\n#ideas'}}),
    mk('n-books', 'note', 'Reading list', {day: 4, tags: ['reading'],
      metadata: {body: '# Reading list\\n- The Ocean Makes Room\\n- Small Hours\\n- A Field Guide to Quiet\\n#reading'}}),
    mk('n-notes', 'note', 'Notes on sound', {day: 6, tags: ['music'],
      metadata: {body: '# Notes on sound\\nLeave the first two bars empty. Let the room arrive before the music.\\n#music'}}),

    mk('a-blue', 'audio', 'Blue Hour', {day: 0, tags: ['ambient'], metadata: {artist: 'OG Studio', album: 'Slow Light', duration: 214, year: 2026, genres: ['Ambient']}}),
    mk('a-harlem', 'audio', 'Harlem Nights', {day: 1, metadata: {artist: 'OG Studio', album: 'Slow Light', duration: 187, year: 2026, genres: ['Jazz']}}),
    mk('a-sunday', 'audio', 'Sunday Tapes', {day: 1, file: 'midnight-loop.wav', metadata: {artist: 'Local Tapes', album: 'Sunday', duration: 32, year: 2025}}),
    mk('a-green', 'audio', 'Green Hour', {day: 2, file: 'green-hour.wav', metadata: {artist: 'OG Studio', album: 'Field Notes', duration: 24, year: 2025}}),
    mk('a-midnight', 'audio', 'Midnight Loop', {day: 3, file: 'midnight-loop.wav', metadata: {artist: 'OG Studio', album: 'Field Notes', duration: 32, year: 2024}}),
    mk('a-quiet', 'audio', 'Quiet Signal', {day: 3, file: 'quiet-signal.wav', metadata: {artist: 'Local Tapes', album: 'Signal', duration: 18, year: 2024}}),
    mk('a-after', 'audio', 'After Rain', {day: 5, metadata: {artist: 'OG Studio', album: 'Slow Light', duration: 198, year: 2023}}),
    mk('a-low', 'audio', 'Low Tide', {day: 7, metadata: {artist: 'Coastline', album: 'Tides', duration: 241, year: 2023}}),

    mk('v-kites', 'video', 'Kites at Dawn', {day: 0, mime: 'video/mp4', progress: {pos: 371, updatedAt: now}, metadata: {duration: 742, year: 2026, artwork: svg('KITES', '#204d3c', '#8ab08b')}}),
    mk('v-blue', 'video', 'Blue Hour', {day: 1, mime: 'video/mp4', progress: {pos: 411, updatedAt: now}, metadata: {duration: 534, year: 2026, artwork: svg('BLUE', '#163a4b', '#78a8a2')}}),
    mk('v-motion', 'video', 'OG Motion Sample', {day: 4, mime: 'video/mp4', file: 'og-motion.mp4', metadata: {duration: 12, year: 2026, artwork: url('og-motion-poster.jpg')}}),
    mk('v-drive', 'video', 'Night Drive', {day: 5, mime: 'video/mp4', metadata: {duration: 618, year: 2025, artwork: svg('NIGHT', '#1c2038', '#6d7196')}}),
    mk('v-coast', 'video', 'Coastline', {day: 8, mime: 'video/mp4', metadata: {duration: 423, year: 2025, artwork: svg('COAST', '#2b4438', '#c0a97d')}}),

    mk('d-coast', 'document', 'Coastline survey.pdf', {day: 1, mime: 'application/pdf', file: 'reader-sample.pdf'}),
    mk('d-rent', 'document', 'Rent agreement 2026.pdf', {day: 3, mime: 'application/pdf', file: 'reader-sample.pdf'}),
    mk('d-reader', 'document', 'Reader Fixture', {day: 9, mime: 'application/pdf', file: 'reader-sample.pdf'}),

    mk('i-1042', 'image', 'IMG_1042', {day: 0, mime: 'image/jpeg', path: svg('SHORE', '#315247', '#c7b58a')}),
    mk('i-1043', 'image', 'IMG_1043', {day: 0, mime: 'image/jpeg', path: svg('TIDE', '#26435a', '#9db9b2')}),
    mk('i-1044', 'image', 'IMG_1044', {day: 1, mime: 'image/jpeg', path: svg('FIELD', '#3b4a2c', '#d1c48c')}),
    mk('i-1045', 'image', 'IMG_1045', {day: 1, mime: 'image/jpeg', path: svg('STONE', '#3b3b42', '#b7a99a')}),
    mk('i-1046', 'image', 'IMG_1046', {day: 2, mime: 'image/jpeg', path: svg('PINES', '#1f3d2c', '#8fb08a')}),
    mk('i-1047', 'image', 'IMG_1047', {day: 2, mime: 'image/jpeg', path: svg('WINDOW', '#4a3f34', '#d9c3a1')}),
  ];
  const q = indexedDB.open('og');
  const db = await new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.result); });
  const tx = db.transaction('library-items', 'readwrite');
  const store = tx.objectStore('library-items');
  items.forEach(item => store.put(item));
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = rej; });
  db.close();
  return items.length;
}"""


def check(condition: bool, label: str) -> bool:
    print(("  ok  " if condition else " FAIL ") + label)
    return bool(condition)


def visible_nav(page):
    for nav in page.locator("nav[aria-label='Primary navigation']").all():
        if nav.is_visible():
            return nav
    restore = page.get_by_role("button", name="Show navigation")
    if restore.count() and restore.first.is_visible():
        restore.first.click()
        page.wait_for_timeout(250)
    for nav in page.locator("nav[aria-label='Primary navigation']").all():
        if nav.is_visible():
            return nav
    return page.locator("nav[aria-label='Primary navigation']").last


def shot(page, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    page.screenshot(path=str(path), animations="disabled")
    print(f"saved {path.relative_to(ROOT)}")


def main() -> int:
    results: list[bool] = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True,
            executable_path=CHROME,
            args=["--no-sandbox", "--allow-file-access-from-files"],
        )
        context = browser.new_context(
            viewport={"width": 360, "height": 800},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
        )
        page = context.new_page()
        errors: list[str] = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        page.goto(URL, wait_until="load")
        page.wait_for_timeout(900)
        shot(page, STILLS / "welcome.png")

        page.get_by_role("button", name="Get started").click()
        page.wait_for_timeout(350)
        shot(page, STILLS / "passphrase.png")
        page.get_by_placeholder("At least 8 characters").fill(PASSPHRASE)
        page.get_by_placeholder("Type it again").fill(PASSPHRASE)
        page.get_by_role("button", name="Create library").click()
        page.wait_for_timeout(900)
        skip = page.get_by_role("button", name="Not now")
        if skip.count() and skip.first.is_visible():
            skip.first.click()
        page.wait_for_timeout(500)

        page.wait_for_function(
            """() => new Promise(resolve => {
              const q = indexedDB.open('og');
              q.onsuccess = () => {
                const db = q.result;
                resolve(db.objectStoreNames.contains('library-items'));
                db.close();
              };
              q.onerror = () => resolve(false);
            })""",
            timeout=30000,
        )
        seeded = page.evaluate(SEED_JS)
        results.append(check(seeded == 27, f"seeded {seeded} sample items"))

        page.reload(wait_until="load")
        page.wait_for_timeout(900)
        lock = page.locator("input[placeholder='Passphrase']")
        results.append(check(lock.count() > 0, "lock screen shown after reload"))
        shot(page, STILLS / "lock.png")
        if lock.count():
            lock.fill(PASSPHRASE)
            page.get_by_role("button", name="Unlock").click()
        page.wait_for_timeout(900)

        for module in ("Home", "Notes", "Files", "Music", "Movies"):
            visible_nav(page).get_by_role("button", name=module, exact=True).first.click()
            page.wait_for_timeout(750)
            width = page.evaluate(
                "() => [document.documentElement.scrollWidth, window.innerWidth]"
            )
            results.append(check(width[0] <= width[1] + 1, f"{module} has no sideways overflow"))
            shot(page, SHOTS / f"{module.lower()}.png")

        visible_nav(page).get_by_role("button", name="Music", exact=True).first.click()
        page.wait_for_timeout(700)
        play = page.locator("button[aria-label^='Play Sunday Tapes']").first
        results.append(check(play.count() > 0, "a playable track is present"))
        if play.count():
            play.click()
            page.wait_for_timeout(500)
            mini = page.locator("button[aria-label^='Open now playing: ']").first
            if mini.count():
                mini.click()
                page.wait_for_timeout(700)
                shot(page, STILLS / "player.png")
                artwork = page.locator("div[role='group'][aria-label^='Album artwork']").first
                if artwork.count():
                    box = artwork.bounding_box()
                    cdp = context.new_cdp_session(page)
                    x = box["x"] + box["width"] / 2
                    y = box["y"] + box["height"] / 2
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y, "id": 1}]})
                    for step in range(1, 5):
                        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y + step * 28, "id": 1}]})
                        page.wait_for_timeout(30)
                    shot(page, STILLS / "player-drag.png")
                    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})

        results.append(check(not errors, "no page errors" + (": " + errors[0] if errors else "")))
        browser.close()

    print(f"RESULT {sum(results)}/{len(results)} checks passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
