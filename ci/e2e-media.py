"""Deep media/files E2E: seed audio/video/document items, then exercise the
Liked action, watched toggle, fullscreen floating nav, and back navigation.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-media.py
"""
import os
import sys
from playwright.sync_api import sync_playwright

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
# A local file:// build loads its dynamic chunks only with file access allowed.
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASS = "correct horse battery staple"

results = []
def check(cond, label):
    ok = bool(cond); results.append(ok); print(("  ok  " if ok else " FAIL ") + label)

def vnav(pg):
    for n in pg.locator("nav[aria-label='Primary navigation']").all():
        if n.is_visible(): return n
    restore = pg.get_by_role("button", name="Show navigation")
    if restore.count() and restore.first.is_visible():
        restore.first.click()
        pg.wait_for_timeout(200)
    for n in pg.locator("nav[aria-label='Primary navigation']").all():
        if n.is_visible(): return n
    return pg.locator("nav[aria-label='Primary navigation']").last

def seed(pg):
    return pg.evaluate("""async () => {
      const now = Date.now();
      const mk = (id, kind, title, mime, extra={}) => ({
        id, kind, title, mime, size: 1024, blobKey: null,
        sourceDevice: 'test', createdAt: now, modifiedAt: now,
        tags: [], collections: [],
        flags: {pinned:false, hidden:false, vault:false},
        metadata: extra,
      });
      const q = indexedDB.open('og');
      const db = await new Promise((res, rej) => { q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.result); });
      const tx = db.transaction('library-items', 'readwrite');
      const store = tx.objectStore('library-items');
      store.put(mk('seed-audio-1','audio','Test Song One','audio/mpeg',{artist:'Test Artist',album:'Test Album'}));
      store.put(mk('seed-video-1','video','Test Movie One','video/mp4',{duration: 120}));
      store.put(mk('seed-doc-1','document','Test Document','application/pdf',{}));
      await new Promise((res, rej) => { tx.oncomplete=res; tx.onerror=rej; });
      return 'seeded';
    }""")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"] + EXTRA_ARGS)
    pg = b.new_page(viewport={"width": 420, "height": 860})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until="load"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Get started").click()
    pg.get_by_placeholder("At least 8 characters").fill(PASS)
    pg.get_by_placeholder("Type it again").fill(PASS)
    pg.get_by_role("button", name="Create library").click(); pg.wait_for_timeout(500)
    nn = pg.get_by_role("button", name="Not now")
    if nn.count() and nn.first.is_visible(): nn.first.click()
    pg.wait_for_timeout(700)

    seed(pg)
    # Force the store to re-read seeded data.
    pg.reload(wait_until="load"); pg.wait_for_timeout(1000)
    lp = pg.locator("input[placeholder='Passphrase']")
    if lp.count():
        lp.fill(PASS); pg.get_by_role("button", name="Unlock").click(); pg.wait_for_timeout(800)

    print("\n== music: seeded track and Liked action ==")
    vnav(pg).get_by_role("button", name="Music", exact=True).first.click(); pg.wait_for_timeout(600)
    body = pg.locator("body").inner_text()
    check("Test Song One" in body, "seeded audio appears in Music")
    detail = pg.get_by_role("button", name="Details for Test Song One")
    check(detail.count() > 0, "track detail button present")
    # The Liked action lives in the per-track overflow menu in the list.
    opts = pg.get_by_role("button", name="Options for Test Song One")
    check(opts.count() > 0, "per-track options button present")
    if opts.count():
        opts.first.click(); pg.wait_for_timeout(300)
        liked = pg.get_by_role("menuitem", name="Add to Liked")
        check(liked.count() > 0, "Add to Liked action is available (onUpdateItem wired)")
        if liked.count():
            liked.first.click(); pg.wait_for_timeout(600)
            opts.first.click(); pg.wait_for_timeout(300)
            check(pg.get_by_role("menuitem", name="Remove from Liked").count() > 0,
                  "Liked state toggles after adding")
            pg.keyboard.press("Escape")
            pg.wait_for_timeout(200)

    print("\n== share layer ==")
    if detail.count():
        detail.first.click(); pg.wait_for_timeout(400)
        share = pg.get_by_role("button", name="Share", exact=True)
        check(share.count() > 0, "media detail opens the share layer")
        if share.count():
            share.first.click(); pg.wait_for_timeout(400)
            dialog = pg.get_by_role("dialog", name="Share", exact=True)
            check(dialog.count() > 0, "share sheet opens instead of sharing silently")
            if dialog.count():
                text = dialog.first.inner_text()
                check("Test Song One" in text, "share sheet previews the exact item")
                check("No local file paths" in text, "share sheet states its privacy guard")
                copy = dialog.first.get_by_role("button", name="Copy text")
                if copy.count():
                    copy.first.click(); pg.wait_for_timeout(400)
                    check(pg.get_by_role("status").count() > 0, "copy action reports an outcome")
                dialog.first.get_by_role("button", name="Close share sheet").first.click()
                pg.wait_for_timeout(200)
        pg.get_by_role("button", name="Close details").first.click()
        pg.wait_for_timeout(200)

    print("\n== movies: seeded video and watched toggle ==")
    vnav(pg).get_by_role("button", name="Movies", exact=True).first.click(); pg.wait_for_timeout(600)
    body = pg.locator("body").inner_text()
    check("Test Movie One" in body, "seeded video appears in Movies")
    check(pg.get_by_role("button", name="Play Test Movie One").count() > 0,
          "tapping the movie card plays; it no longer opens details")
    vd = pg.get_by_role("button", name="Details for Test Movie One")
    check(vd.count() > 0, "movie detail button still one tap away")
    if vd.count():
        vd.first.click(); pg.wait_for_timeout(400)
        watched = pg.get_by_role("button", name="Mark as watched")
        check(watched.count() > 0, "watched toggle renders in detail (props destructured)")
        if watched.count():
            watched.first.click(); pg.wait_for_timeout(600)
            check(pg.get_by_role("button", name="Mark as unwatched").count() > 0,
                  "watched state toggles after marking")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

    print("\n== files: seeded document ==")
    vnav(pg).get_by_role("button", name="Files", exact=True).first.click(); pg.wait_for_timeout(600)
    body = pg.locator("body").inner_text()
    check("Test Document" in body, "seeded document appears in Files")

    print("\n== fullscreen floating nav ==")
    # Open a full-screen sheet from movies detail and confirm nav collapses.
    vnav(pg).get_by_role("button", name="Movies", exact=True).first.click(); pg.wait_for_timeout(400)
    pg.get_by_role("button", name="Details for Test Movie One").first.click(); pg.wait_for_timeout(500)
    show_nav = pg.get_by_role("button", name="Show navigation")
    check(show_nav.count() == 0, "modal sheet keeps the floating restore button out of its way")
    check(pg.get_by_role("dialog", name="Test Movie One").count() > 0,
          "full-screen detail sheet opens")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(350)
    show_nav = pg.get_by_role("button", name="Show navigation")
    check(show_nav.count() > 0, "immersive Movies collapses nav to a floating restore button after the sheet closes")
    if show_nav.count():
        show_nav.first.click(); pg.wait_for_timeout(400)
        check(vnav(pg).is_visible(), "tapping floating button restores the nav")

    print("\n== errors ==")
    check(not errs, "no page errors" + (": " + errs[0] if errs else ""))
    b.close()

passed = sum(results); total = len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed != total: sys.exit(1)
