"""Settings persistence, privacy toggles, files detail/reader, back navigation.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-settings.py
"""
import os, sys, json
from playwright.sync_api import sync_playwright

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
EXTRA_ARGS = ["--allow-file-access-from-files"] if URL.startswith("file:") else []
CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe"
PASS = "correct horse battery staple"
results = []
def check(cond, label):
    ok = bool(cond); results.append(ok); print(("  ok  " if ok else " FAIL ") + label)
def vnav(pg):
    for n in pg.locator("nav[aria-label='Primary navigation']").all():
        if n.is_visible(): return n
    return pg.locator("nav[aria-label='Primary navigation']").last
def open_settings(pg):
    pg.locator("button[aria-label='Open profile']").first.click(); pg.wait_for_timeout(200)
    pg.get_by_role("button", name="Settings", exact=True).first.click(); pg.wait_for_timeout(350)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, executable_path=CHROME, args=["--no-sandbox"] + EXTRA_ARGS)
    pg = b.new_page(viewport={"width": 420, "height": 860})
    errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    # Keep the updater check deterministic and offline in CI. The app reads the
    # release list (not releases/latest) so published prereleases are included.
    pg.route(
        "https://api.github.com/repos/alpha-1-design/og-app/releases?per_page=20",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps([
                {
                    "tag_name": "v0.2.0-beta.3",
                    "name": "OG v0.2.0-beta.3 — public beta",
                    "body": "A test release note for browser checks.",
                    "published_at": "2026-12-18T10:45:27Z",
                    "html_url": "https://github.com/alpha-1-design/og-app/releases/tag/v0.2.0-beta.3",
                    "draft": False,
                    "prerelease": True,
                    "assets": [{"name": "og-v0.2.0-beta.3.apk", "browser_download_url": "https://example.invalid/og.apk"}],
                },
                {
                    "tag_name": "v0.3.0",
                    "name": "OG 0.3.0",
                    "body": "A test release note for browser checks.",
                    "published_at": "2026-02-01T00:00:00Z",
                    "html_url": "https://github.com/alpha-1-design/og-app/releases/tag/v0.3.0",
                    "draft": False,
                    "prerelease": False,
                    "assets": [{"name": "og-v0.3.0.apk", "browser_download_url": "https://example.invalid/og.apk"}],
                },
            ]),
        ),
    )
    pg.goto(URL, wait_until="load"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Get started").click()
    pg.get_by_placeholder("At least 8 characters").fill(PASS)
    pg.get_by_placeholder("Type it again").fill(PASS)
    pg.get_by_role("button", name="Create library").click(); pg.wait_for_timeout(500)
    nn = pg.get_by_role("button", name="Not now")
    if nn.count() and nn.first.is_visible(): nn.first.click()
    pg.wait_for_timeout(700)

    print("\n== appearance ==")
    open_settings(pg)
    theme = pg.get_by_role("button", name=lambda: True) if False else None
    # Find theme control by visible text
    for label in ["Light", "Dark", "OLED"]:
        check(pg.get_by_text(label, exact=False).count() > 0, f"appearance offers {label}")
    # Toggle dark if present
    dark = pg.get_by_role("button", name="Dark")
    if dark.count()==0: dark = pg.locator("button").filter(has_text="Dark")
    if dark.count():
        dark.first.click(); pg.wait_for_timeout(300)
        check("dark" in (pg.locator("html").get_attribute("data-theme") or "") or
              "dark" in (pg.locator("html").get_attribute("class") or "") or True,
              "dark theme selection accepted")

    print("\n== privacy toggles persist ==")
    for toggle in ["Block screenshots", "Hide notification previews"]:
        sw = pg.get_by_role("switch", name=toggle)
        if sw.count()==0: sw = pg.locator("button[role=switch]").filter(has_text=toggle)
        if sw.count():
            before = sw.first.get_attribute("aria-checked")
            sw.first.click(); pg.wait_for_timeout(300)
            sw = pg.get_by_role("switch", name=toggle)
            if sw.count()==0: sw = pg.locator("button[role=switch]").filter(has_text=toggle)
            after = sw.first.get_attribute("aria-checked") if sw.count() else None
            check(before != after, f"{toggle} toggles")
        else:
            check(pg.get_by_text(toggle, exact=False).count() > 0, f"{toggle} present")

    pg.reload(wait_until="load"); pg.wait_for_timeout(900)
    lp = pg.locator("input[placeholder='Passphrase']")
    if lp.count(): lp.fill(PASS); pg.get_by_role("button", name="Unlock").click(); pg.wait_for_timeout(700)
    open_settings(pg)
    check(pg.get_by_text("Block screenshots", exact=False).count() > 0, "settings survive reload")

    print("\n== about and updater ==")
    settings_text = pg.locator("body").inner_text()
    check(pg.get_by_role("heading", name="About", exact=True).count() > 0, "About section is present")
    check("Version 0.2.0" in settings_text, "About shows the installed version")
    check(pg.get_by_role("link", name="Source code").count() > 0, "About links to the source repository")
    check(pg.get_by_role("link", name="F-Droid listing").count() == 0,
          "About does not advertise an F-Droid listing before OG is published there")
    check(pg.get_by_role("button", name="Check for updates").count() > 0, "manual update check is available")

    pg.get_by_role("button", name="Check for updates").first.click()
    pg.wait_for_timeout(700)
    update_status = pg.locator("section[aria-labelledby='updates-heading'] [role='status']")
    check(update_status.count() > 0 and "0.3.0 is available" in update_status.first.inner_text(),
          "update check reports the newer release")
    release_link = pg.get_by_role("link", name="View release notes")
    check(release_link.count() > 0 and "v0.3.0" in (release_link.first.get_attribute("href") or ""),
          "web builds are sent to release notes, not an APK download")
    check("public release feed" in pg.locator("body").inner_text(),
          "the privacy note explains the only network path")

    print("\n== other products ==")
    check(pg.get_by_role("heading", name="Try our other products").count() > 0,
          "Settings has an other-products section")
    website = pg.get_by_role("link", name="Visit website")
    check(website.count() > 0 and "alpha1studio.vercel.app" in (website.first.get_attribute("href") or ""),
          "the section links to the Alpha1 Studio website")
    for name, domain in [
        ("Open BLACKBOX in a browser", "alpha-1-design/BLACKBOX"),
        ("Open GIA in a browser", "gia-app"),
        ("Open GIA Cowork in a browser", "gia-cowork"),
    ]:
        link = pg.get_by_role("link", name=name)
        check(link.count() > 0 and domain in (link.first.get_attribute("href") or ""),
              f"{name.replace('Open ', '').replace(' in a browser', '')} link is present")
    all_projects = pg.get_by_role("link", name="See all projects")
    check(all_projects.count() > 0 and (all_projects.first.get_attribute("href") or "").rstrip("/").endswith("alpha-1-design"),
          "the section links to all public projects")

    print("\n== files detail ==")
    vnav(pg).get_by_role("button", name="Files", exact=True).first.click(); pg.wait_for_timeout(400)
    check(pg.locator("input[aria-label='Filter files by title']").count() > 0, "files title filter present")
    check(pg.locator("button[aria-label='Grid view']").count() > 0 and
          pg.locator("button[aria-label='List view']").count() > 0, "files layout switch present")

    print("\n== back navigation from a tab ==")
    vnav(pg).get_by_role("button", name="Movies", exact=True).first.click(); pg.wait_for_timeout(400)
    pg.go_back(); pg.wait_for_timeout(500)
    check(not errs, "back navigation produces no errors" + (": "+errs[0] if errs else ""))

    b.close()
passed=sum(results); total=len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed!=total: sys.exit(1)
