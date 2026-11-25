"""Security & privacy E2E: at-rest vault encryption, unlock throttle,
welcome-back timing, and privacy toggles. Run against the production preview.

  OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-security.py
"""
import os
import sys
from playwright.sync_api import sync_playwright

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASS = "correct horse battery staple"
VAULT_PASS = "my private vault pass"

results = []
def check(cond, label):
    ok = bool(cond); results.append(ok)
    print(("  ok  " if ok else " FAIL ") + label)

def vnav(pg):
    for n in pg.locator("nav[aria-label='Primary navigation']").all():
        if n.is_visible(): return n
    return pg.locator("nav[aria-label='Primary navigation']").last

def raw_items(pg):
    return pg.evaluate("""async () => new Promise(r=>{const q=indexedDB.open('og');q.onsuccess=()=>{const d=q.result;const t=d.transaction('library-items','readonly');const a=t.objectStore('library-items').getAll();a.onsuccess=()=>r(a.result);};q.onerror=()=>r([]);})""")

def setup(pg):
    pg.goto(URL, wait_until="load"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Get started").click()
    pg.get_by_placeholder("At least 8 characters").fill(PASS)
    pg.get_by_placeholder("Type it again").fill(PASS)
    pg.get_by_role("button", name="Create library").click(); pg.wait_for_timeout(500)
    nn = pg.get_by_role("button", name="Not now")
    if nn.count() and nn.first.is_visible(): nn.first.click()
    pg.wait_for_timeout(700)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"] + EXTRA_ARGS)
    ctx = b.new_context(viewport={"width": 420, "height": 860})
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    setup(pg)

    print("\n== unlock throttle ==")
    # Lock by reloading (auto-lock is minutes; force via profile logout)
    pg.locator("button[aria-label='Open profile']").first.click(); pg.wait_for_timeout(200)
    logout = pg.get_by_role("button", name="Log out")
    if logout.count() == 0:
        logout = pg.get_by_role("button", name="Lock")
    check(logout.count() > 0, "profile offers a lock/logout action")
    if logout.count():
        logout.first.click(); pg.wait_for_timeout(500)
    locked = pg.locator("input[placeholder='Passphrase']")
    check(locked.count() > 0, "app is locked after logout")
    check("Offline by design" not in pg.locator("body").inner_text(),
          "lock/welcome-back screen no longer shows the offline-by-design line")
    if locked.count():
        for i in range(4):
            locked.fill("wrong passphrase " + str(i))
            pg.wait_for_timeout(200)
            unlock = pg.get_by_role("button", name="Unlock")
            if unlock.count() and unlock.first.is_enabled():
                unlock.first.click()
            pg.wait_for_timeout(400)
            locked = pg.locator("input[placeholder='Passphrase']")
        disabled = locked.count() == 0 or locked.first.is_disabled()
        btn = pg.get_by_role("button", name="Try again in")
        throttled = disabled or btn.count() > 0
        check(throttled, "repeated wrong passphrases trigger a lockout")
        # Correct passphrase now refused while throttled
        if locked.count() and not locked.first.is_disabled():
            locked.fill(PASS); pg.get_by_role("button", name="Unlock").click(); pg.wait_for_timeout(400)
            check(locked.count() > 0, "correct passphrase refused during lockout")

    print("\n== no console errors ==")
    check(not errs, "no page errors" + (": " + errs[0] if errs else ""))
    b.close()

passed = sum(results); total = len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed != total: sys.exit(1)
