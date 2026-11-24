"""E2E for the final OG polish pass: Files density, track overflow menu,
queue reordering, artwork palette/waveform, decade playlists, and video/PiP.

Run: OG_E2E_URL=http://127.0.0.1:4173/ python ci/e2e-polish.py
"""
import os
import sys
from playwright.sync_api import sync_playwright
from seed_helpers import ensure_test_assets, seed_test_library

URL = os.environ.get("OG_E2E_URL", "http://127.0.0.1:4173/")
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
    # Music/Movies collapse the bar into a floating restore button by design.
    restore = pg.get_by_role("button", name="Show navigation")
    if restore.count() and restore.first.is_visible():
        restore.first.click()
        pg.wait_for_timeout(200)
    for node in pg.locator("nav[aria-label='Primary navigation']").all():
        if node.is_visible():
            return node
    return pg.locator("nav[aria-label='Primary navigation']").last


def upcoming_titles(pg):
    section = pg.locator("section[aria-label='Up next']")
    if not section.count():
        return []
    return [
        (node.get_attribute("aria-label") or "").split(". Drag")[0]
        for node in section.locator("ul > li").all()
    ]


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
    pg.wait_for_timeout(900)

    # Media fixtures are test-only; the shipped app starts with an empty library.
    seed_test_library(pg)
    pg.reload(wait_until="load")
    pg.wait_for_timeout(1000)
    passphrase = pg.locator("input[placeholder='Passphrase']")
    if passphrase.count():
        passphrase.fill(PASS)
        pg.get_by_role("button", name="Unlock").click()
        pg.wait_for_timeout(800)
    pg.wait_for_timeout(600)

    print("\n== files breathing room ==")
    vnav(pg).get_by_role("button", name="Files", exact=True).first.click()
    pg.wait_for_timeout(600)
    body = pg.locator("body").inner_text()
    check("Read PDF" not in body, "manual Read PDF action is gone")
    check("On-device discovery requires" not in body, "stale discovery copy is gone")
    check("Private on this device" in body, "Files shows calm mobile copy")
    chips = pg.locator("[aria-label='Filter files']")
    chip_class = chips.get_attribute("class") or "" if chips.count() else ""
    scroller = chips.locator("xpath=..")
    scroll_class = scroller.get_attribute("class") or "" if scroller.count() else ""
    check("w-max" in chip_class and "overflow-x-auto" in scroll_class,
          "filter chips stay in one horizontal scroll row")
    chip_buttons = chips.locator("button").all()
    check(len(chip_buttons) == 10, "all ten filter chips exist")
    scrollable = scroller.evaluate(
        "el => el.scrollWidth > el.clientWidth + 4"
    ) if scroller.count() else False
    check(scrollable, "filter row scrolls so every chip is reachable")
    if scroller.count():
        scroller.evaluate("el => { el.scrollLeft = el.scrollWidth; }")
        pg.wait_for_timeout(200)
        last_box = chip_buttons[-1].bounding_box()
        row_box = scroller.bounding_box()
        reachable = bool(last_box and row_box
                         and last_box["x"] >= row_box["x"] - 1
                         and last_box["x"] + last_box["width"] <= row_box["x"] + row_box["width"] + 2)
        check(reachable, "last filter chip scrolls fully into view")
        scroller.evaluate("el => { el.scrollLeft = 0; }")
    grid = pg.locator("ul.grid").first
    if grid.count():
        columns = grid.evaluate("el => getComputedStyle(el).gridTemplateColumns").split()
        check(len(columns) == 2, f"Files uses roomy columns on a phone (columns={len(columns)})")
    else:
        check(False, "Files grid is present")

    print("\n== music menu and artwork ==")
    vnav(pg).get_by_role("button", name="Music", exact=True).first.click()
    pg.wait_for_timeout(1200)
    music_text = pg.locator("body").inner_text()
    check("Green Hour" in music_text and "Quiet Signal" in music_text,
          "expanded sample library gives the player more than one look")
    tone = pg.locator("header[data-artwork-tone='true']")
    check(tone.count() > 0 and "--music-tone" in (tone.first.get_attribute("style") or ""),
          "Music header carries a restrained artwork tone instead of a flat wash")
    check(pg.locator(".og-artwork-ambient").count() >= 2,
          "music surfaces use layered ambient colour instead of one flat tint")

    chip_2010 = pg.get_by_role("button", name="2010s", exact=True)
    chip_2020 = pg.get_by_role("button", name="2020s", exact=True)
    check(chip_2010.count() > 0 and chip_2020.count() > 0,
          "decade smart playlists appear when real release years exist")
    if chip_2020.count():
        desc = chip_2020.first.get_attribute("title") or ""
        check("release year" in desc and "2029" in desc,
              "2020s playlist explains that it uses release metadata")
    one_strip = pg.evaluate("""() => {
        const group = document.querySelector('[aria-label="Music filters"]');
        if (!group) return false;
        const labels = ['Top charts', 'Liked', 'Ambient', 'All media'];
        const buttons = [...group.querySelectorAll('button')].map(b => b.textContent || '');
        const scroller = group.closest('.chip-scroller');
        return labels.every(label => buttons.some(text => text.includes(label)))
          && Boolean(scroller && getComputedStyle(scroller).overflowX === 'auto');
    }""")
    check(one_strip, "smart, genre and organization chips share one horizontal strip")

    options = pg.get_by_role("button", name="Options for Midnight Loop")
    check(options.count() > 0, "per-track overflow button exists")
    if options.count():
        options.first.click()
        pg.wait_for_timeout(250)
        menu = pg.get_by_role("menu")
        check(menu.count() > 0 and menu.first.is_visible(), "three-dot menu is actually visible")
        if menu.count() and menu.first.is_visible():
            box = menu.first.bounding_box()
            check(box is not None and box["x"] >= -1 and box["y"] >= -1
                  and box["x"] + box["width"] <= 421 and box["y"] + box["height"] <= 861,
                  "menu stays inside the viewport instead of being clipped")
        create = menu.get_by_role("menuitem", name="Create cover art")
        check(create.count() == 1, "Create cover art is offered for artwork-less tracks")
        if create.count():
            create.first.click()
            pg.wait_for_timeout(600)
        options.first.click()
        pg.wait_for_timeout(250)
        menu2 = pg.get_by_role("menu")
        check(menu2.count() == 0 or menu2.get_by_role("menuitem", name="Create cover art").count() == 0,
              "generated cover is saved, so the action no longer repeats")
        if menu2.count():
            check(menu2.get_by_role("menuitem", name="Play next").count() == 1
                  and menu2.get_by_role("menuitem", name="Add to Liked").count() == 1,
                  "queue and Liked actions remain in the menu")
            close = pg.get_by_role("button", name="Close track options")
            if close.count():
                close.first.click()

    print("\n== detail sheet play ==")
    detail_button = pg.get_by_role("button", name="View details for Midnight Loop")
    if detail_button.count():
        detail_button.first.click()
        pg.wait_for_timeout(400)
        detail_dialog = pg.get_by_role("dialog", name="Midnight Loop")
        check(detail_dialog.count() > 0, "track detail opens")
        if detail_dialog.count():
            detail_play = detail_dialog.first.get_by_role("button", name="Play", exact=True)
            check(detail_play.count() > 0, "detail sheet has an active Play action")
            if detail_play.count():
                detail_play.first.click()
                pg.wait_for_timeout(800)
                check(pg.get_by_role("dialog", name="Midnight Loop").count() == 0,
                      "detail sheet closes when Play is tapped")
                check(pg.get_by_role("button", name="Open now playing: Midnight Loop").count() > 0,
                      "playback actually starts from the detail sheet")
                close_player = pg.get_by_role("button", name="Close player")
                if close_player.count():
                    close_player.first.click()
                    pg.wait_for_timeout(250)

    print("\n== queue reordering ==")
    play = pg.get_by_role("button", name="Play Midnight Loop")
    if play.count():
        play.first.click()
        pg.wait_for_timeout(1200)
        pg.get_by_role("button", name="Open now playing: Midnight Loop").first.click()
        pg.wait_for_timeout(500)
        pg.get_by_role("button", name="Open queue").first.click()
        pg.wait_for_timeout(400)
        before = upcoming_titles(pg)
        check(len(before) >= 2, f"Up next has multiple rows to reorder (found {len(before)})")
        if len(before) >= 2:
            draggable_rows = pg.locator("section[aria-label='Up next'] li button[aria-label^='Drag ']").count()
            check(draggable_rows >= 2, f"queue rows advertise drag reordering ({draggable_rows} rows)")
            source = pg.locator("li[aria-label^='Green Hour']").first
            target = pg.locator("li[aria-label^='Quiet Signal']").first
            if source.count() and target.count():
                handle = source.locator("button[aria-label^='Drag ']").first
                origin = handle.bounding_box()
                destination = target.bounding_box()
                if origin and destination:
                    pg.mouse.move(origin["x"] + origin["width"] / 2, origin["y"] + origin["height"] / 2)
                    pg.mouse.down()
                    pg.mouse.move(destination["x"] + destination["width"] / 2, destination["y"] + destination["height"] / 2, steps=14)
                    pg.mouse.up()
                pg.wait_for_timeout(400)
            after = upcoming_titles(pg)
            check(after != before, f"dragging changes Up next order ({before} -> {after})")
        pg.get_by_role("button", name="Close queue").first.click()
        pg.wait_for_timeout(300)

        print("\n== artwork palette and waveform ==")
        surface = pg.locator("div[style*='--player-primary']")
        check(surface.count() > 0, "player screen receives the artwork palette")
        if surface.count():
            style = surface.first.get_attribute("style") or ""
            check("--player-primary: #" in style or "--player-primary: rgb" in style,
                  "dominant artwork colour fills the playing screen")
            check("--ambient-a" in style and "--ambient-b" in style,
                  "playing screen layers multiple artwork colours")
        waveform = pg.evaluate("""() => {
            const timeline = document.querySelector('[data-waveform="timeline"]');
            if (!timeline) return null;
            const playhead = timeline.querySelector('[data-waveform-playhead]');
            return {
              bars: timeline.querySelectorAll('[data-waveform-bar]').length,
              estimated: timeline.getAttribute('data-waveform-estimated'),
              playheadTransition: playhead ? getComputedStyle(playhead).transitionDuration : null,
            };
        }""")
        check(waveform is not None and waveform["bars"] >= 100,
              f"waveform timeline renders a measured, mirrored shape ({waveform['bars'] // 2 if waveform else 0} bars x 2 layers)")
        if waveform:
            check(waveform["playheadTransition"] in ("0s", "0s, 0s"),
                  "playhead moves linearly instead of easing like a UI animation")
            check(waveform["estimated"] == "false",
                  "bundled audio supplies real peaks instead of a decorative pattern")
        pg.get_by_role("button", name="Collapse player").first.click()
        pg.wait_for_timeout(300)
        close_player = pg.get_by_role("button", name="Close player")
        check(close_player.count() > 0, "mini player has an explicit close action")
        if close_player.count():
            close_player.first.click()
            pg.wait_for_timeout(300)
            check(pg.get_by_role("button", name="Open now playing: Midnight Loop").count() == 0,
                  "mini player clears from above the nav bar")

    print("\n== movies, landscape, and picture in picture ==")
    vnav(pg).get_by_role("button", name="Movies", exact=True).first.click()
    pg.wait_for_timeout(900)
    movie_text = pg.locator("body").inner_text()
    check("OG Motion Sample" in movie_text, "sample video is visible in Movies")
    featured_play = pg.get_by_role("button", name="Play", exact=True)
    if featured_play.count():
        featured_play.first.click()
        pg.wait_for_timeout(1200)
        dialog = pg.get_by_role("dialog", name="Now playing video: OG Motion Sample")
        check(dialog.count() > 0 and dialog.first.is_visible(), "video opens in a dedicated player")
        video_ready = pg.evaluate("""() => {
            const video = document.querySelector('video');
            return video ? video.readyState : -1;
        }""")
        check(video_ready >= 1, f"sample video decodes in the browser (readyState={video_ready})")
        pip_button = pg.get_by_role("button", name="Enter picture in picture")
        check(pip_button.count() > 0, "Picture-in-picture action is present")
        pip_enabled = pg.evaluate("Boolean(document.pictureInPictureEnabled)")
        if pip_button.count():
            check(pip_button.first.is_disabled() == (not pip_enabled),
                  f"PiP button correctly follows browser support (enabled={pip_enabled})")
        check(pg.get_by_role("button", name="Toggle fullscreen").count() > 0,
              "fullscreen action is present")

        # Media-player convention: a gesture produces a visible HUD immediately.
        player_area = pg.locator("div.touch-none").first
        area_box = player_area.bounding_box()
        if area_box:
            x = area_box["x"] + area_box["width"] / 2
            y = area_box["y"] + area_box["height"] / 2
            pg.mouse.move(x, y)
            pg.mouse.down()
            pg.mouse.move(x - 120, y, steps=10)
            check(pg.get_by_role("status").filter(has_text="Forward").count() > 0
                  or pg.get_by_role("status").filter(has_text="Back").count() > 0
                  or pg.get_by_role("status").filter(has_text="Brightness").count() > 0
                  or pg.get_by_role("status").filter(has_text="Volume").count() > 0,
                  "video gestures show an on-screen HUD")
            pg.mouse.up()

        pg.set_viewport_size({"width": 860, "height": 420})
        pg.wait_for_timeout(350)
        video_box = pg.locator("video").first.bounding_box()
        check(video_box is not None and video_box["width"] > video_box["height"],
              "video layout adapts to landscape")
        pg.get_by_role("button", name="Close video").first.click()
        pg.wait_for_timeout(300)
        check(pg.get_by_role("dialog", name="Now playing video: OG Motion Sample").count() == 0,
              "closing the video returns to the shelf")

    print("\n== mobile chrome and media polish ==")
    pg.set_viewport_size({"width": 420, "height": 860})
    pg.wait_for_timeout(300)
    vnav(pg).get_by_role("button", name="Notes", exact=True).first.click()
    pg.wait_for_timeout(400)
    new_note = pg.get_by_role("button", name="New note")
    if new_note.count():
        new_note.first.click()
        pg.wait_for_timeout(400)
        nav_visible = any(n.is_visible() for n in pg.locator("nav[aria-label='Primary navigation']").all())
        check(not nav_visible, "bottom nav steps aside while a note is open")
        back = pg.get_by_role("button", name="Back to notes")
        if back.count():
            back.first.click()
            pg.wait_for_timeout(300)

    vnav(pg).get_by_role("button", name="Music", exact=True).first.click()
    pg.wait_for_timeout(500)
    charts = pg.get_by_role("button", name="Top charts")
    check(charts.count() > 0, "Top charts has its own entry point")
    if charts.count():
        charts.first.click()
        pg.wait_for_timeout(300)
        chart = pg.get_by_role("dialog", name="Top charts")
        check(chart.count() > 0, "Top charts opens as a sheet")
        if chart.count():
            check("play" in chart.first.inner_text().lower(), "Top charts shows play counts")
            pg.get_by_role("button", name="Close top charts").first.click()
            pg.wait_for_timeout(250)

    vnav(pg).get_by_role("button", name="Home", exact=True).first.click()
    pg.wait_for_timeout(500)
    recent = pg.get_by_role("button", name="Open Midnight Loop")
    if recent.count():
        recent.first.click()
        pg.wait_for_timeout(400)
        check(pg.get_by_role("dialog").count() > 0, "Recently played opens the exact item")
        close_details = pg.get_by_role("button", name="Close details")
        if close_details.count():
            close_details.first.click()
            pg.wait_for_timeout(250)

    pg.locator("button[aria-label='Open profile']").first.click()
    pg.wait_for_timeout(300)
    grabber = pg.locator("[data-sheet-grabber]").last
    grab_box = grabber.bounding_box()
    if grab_box:
        gx = grab_box["x"] + grab_box["width"] / 2
        gy = grab_box["y"] + grab_box["height"] / 2
        pg.mouse.move(gx, gy)
        pg.mouse.down()
        pg.mouse.move(gx, gy + 220, steps=12)
        pg.mouse.up()
        pg.wait_for_timeout(350)
        check(pg.get_by_role("dialog").count() == 0, "sheets dismiss by dragging the handle down")

    print("\n== errors ==")
    check(not errors, "no page errors" + (": " + errors[0] if errors else ""))
    browser.close()

passed = sum(results)
total = len(results)
print(f"\nRESULT {passed}/{total} checks passed")
if passed != total:
    sys.exit(1)
