"""Verify vault items are encrypted at rest and hidden from search.

Run against production preview: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-vault.py
"""
import os
import sys
from playwright.sync_api import sync_playwright

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
APP_PASS = "correct horse battery staple"
VAULT_PASS = "my private vault pass"
SECRET = "TOPSECRET diaries body 9182"

results = []
def check(cond, label):
    ok = bool(cond); results.append(ok); print(("  ok  " if ok else " FAIL ") + label)

def vnav(pg):
    for n in pg.locator("nav[aria-label='Primary navigation']").all():
        if n.is_visible(): return n
    return pg.locator("nav[aria-label='Primary navigation']").last

def raw_items(pg):
    return pg.evaluate("""async () => new Promise(r=>{const q=indexedDB.open('og');q.onsuccess=()=>{const d=q.result;const t=d.transaction('library-items','readonly');const a=t.objectStore('library-items').getAll();a.onsuccess=()=>r(a.result);};q.onerror=()=>r([]);})""")

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"] + EXTRA_ARGS)
    pg = b.new_page(viewport={"width": 420, "height": 860})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until="load"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Get started").click()
    pg.get_by_placeholder("At least 8 characters").fill(APP_PASS)
    pg.get_by_placeholder("Type it again").fill(APP_PASS)
    pg.get_by_role("button", name="Create library").click(); pg.wait_for_timeout(500)
    nn = pg.get_by_role("button", name="Not now")
    if nn.count() and nn.first.is_visible(): nn.first.click()
    pg.wait_for_timeout(700)

    print("\n== create a note with a secret body ==")
    vnav(pg).get_by_role("button", name="Notes", exact=True).first.click(); pg.wait_for_timeout(500)
    pg.get_by_role("button", name="New note").first.click(); pg.wait_for_timeout(400)
    t = pg.locator("input[aria-label='Note title']"); t.click()
    pg.keyboard.press("ControlOrMeta+A"); pg.keyboard.type("Private diary")
    ed = pg.locator("[contenteditable='true'], textarea").first
    if ed.count(): ed.click(); pg.keyboard.type(SECRET)
    pg.wait_for_timeout(900)

    print("\n== set up vault ==")
    pg.locator("button[aria-label='Open profile']").first.click(); pg.wait_for_timeout(200)
    pg.get_by_role("button", name="Settings", exact=True).first.click(); pg.wait_for_timeout(300)
    pg.get_by_text("Private vault", exact=False).first.click(); pg.wait_for_timeout(400)
    pg.get_by_placeholder("Choose a passphrase").fill(VAULT_PASS)
    pg.get_by_role("button", name="Create vault").click(); pg.wait_for_timeout(600)
    check(pg.get_by_text("Private vault", exact=False).count() > 0, "vault created and unlocked")

    print("\n== move the note into the vault ==")
    pg.get_by_role("button", name="Move items in").click(); pg.wait_for_timeout(300)
    move_btns = pg.get_by_role("button", name="Move in")
    check(move_btns.count() > 0, "candidates listed for move-in")
    # Find the row for "Private diary"
    moved = False
    for li in pg.locator("li").all():
        if "Private diary" in (li.inner_text() or ""):
            mb = li.get_by_role("button", name="Move in")
            if mb.count(): mb.first.click(); moved = True; break
    pg.wait_for_timeout(900)
    check(moved, "clicked Move in on the private note")

    print("\n== at-rest storage inspection ==")
    items = raw_items(pg)
    secret_item = next((i for i in items if i.get("title") == "Private diary"), None)
    check(secret_item is not None, "private note found in storage")
    if secret_item:
        check(secret_item.get("flags", {}).get("vault") is True, "item is flagged vault")
        meta = secret_item.get("metadata", {})
        sealed = meta.get("__vaultEncrypted") is True and "encrypted" in meta
        check(sealed, "metadata is a sealed ciphertext envelope")
        blob = str(meta)
        check(SECRET not in blob, "secret body is NOT plaintext at rest")
        env = meta.get("encrypted", {})
        check(isinstance(env.get("data"), str) and len(env.get("data", "")) > 40, "ciphertext payload present")
        check("body" not in meta or SECRET not in str(meta.get("body", "")), "no plaintext body field remains")

    print("\n== hidden from search while in vault ==")
    vnav(pg).get_by_role("button", name="Home", exact=True).first.click(); pg.wait_for_timeout(300)
    pg.locator("button[aria-label='Open Search']").first.click(); pg.wait_for_timeout(300)
    si = pg.locator("input[aria-label='Search library']"); si.fill("TOPSECRET"); pg.wait_for_timeout(500)
    body = pg.locator("body").inner_text()
    check("Private diary" not in body and "0 results" in body, "vault item absent from global search")

    check(not errs, "no page errors" + (": " + errs[0] if errs else ""))
    b.close()

passed = sum(results); total = len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed != total: sys.exit(1)
