# F-Droid Readiness & Submission Guide

This document holds the draft `fdroiddata` recipe and submission checklist for publishing **OG** (`com.og.library`) on F-Droid.

> **Current status:** Ready for submission, pending the `v0.2.0` tag and the `fdroiddata` merge request. OG is **not published on F-Droid yet**. Do not advertise an F-Droid listing in the app or README until the merge request is accepted and the first build succeeds.

## What was prepared in this repository

- **OSI-approved license:** GNU GPL v3.0 or later ([`LICENSE`](../LICENSE), `"license": "GPL-3.0-or-later"` in `package.json`, noted in Settings → About).
- **No prebuilt APKs on `main`:** removed the committed `og-v0.2.0-beta.2.apk` and `.sha256` from the repository root (releases belong on GitHub Releases).
- **No Google Play Services / proprietary blobs:** removed the unused `com.google.gms:google-services` Gradle plugin from `android/build.gradle` and `android/app/build.gradle`.
- **Reproducible APK metadata:** added `dependenciesInfo { includeInApk = false; includeInBundle = false }` to `android/app/build.gradle` so Google's encrypted dependency blob is omitted.
- **Store-safe updater UX:** `src/services/updater.ts` classifies `org.fdroid.fdroid` (and other store installers) as `'android'`, advising users to update through the store so signing keys match. `AboutSection` shows **View release notes** instead of **View signed release** for store builds.
- **Offline by default:** `useLookupStore` defaults online lookups (`lrclib.net`, `api.lyrics.ovh`, `itunes.apple.com`, `api.deezer.com`) to **off**. No accounts, cloud sync, ads, or telemetry exist.
- **Fastlane metadata:** [`fastlane/metadata/android/en-US/`](../fastlane/metadata/android/en-US/) contains `title.txt`, `short_description.txt`, `full_description.txt`, `changelogs/4.txt`, `images/icon.png` (`512×512`), `images/featureGraphic.png` (`1024×500`), and `images/phoneScreenshots/`.
- **Local fonts only:** DM Sans (`@fontsource-variable/dm-sans`) and Patrick Hand (`src/assets/fonts/PatrickHand-Regular.ttf`) are bundled locally; no remote font CDN is hit at build or runtime.

## Draft `fdroiddata` recipe (`metadata/com.og.library.yml`)

Use the `v0.2.0` tag created **after** this F-Droid prep commit (never `v0.2.0-beta.4`, which predates `LICENSE` and the Gradle cleanup).

```yaml
AntiFeatures:
  NonFreeNet:
    en-US: Optional opt-in online lookups (off by default) can query iTunes, Deezer, LRCLIB and lyrics.ovh; manual update checks query the GitHub API only when tapped.

Categories:
  - File Manager
  - Multimedia
  - Reading
  - Writing

License: GPL-3.0-or-later
AuthorName: Alpha1 Studio
WebSite: https://github.com/alpha-1-design/og-app
SourceCode: https://github.com/alpha-1-design/og-app
IssueTracker: https://github.com/alpha-1-design/og-app/issues
Changelog: https://github.com/alpha-1-design/og-app/releases

AutoName: OG

RepoType: git
Repo: https://github.com/alpha-1-design/og-app.git

Builds:
  - versionName: 0.2.0
    versionCode: 5
    commit: v0.2.0
    subdir: android/app
    sudo:
      - apt-get update
      - apt-get install -y nodejs npm
    init:
      - cd ../..
      - node -v
      - npm ci --legacy-peer-deps
      - npm run build
      - npx cap sync android
    gradle:
      - yes
    scandelete:
      - node_modules/

AutoUpdateMode: Version
UpdateCheckMode: Tags
CurrentVersion: 0.2.0
CurrentVersionCode: 5
```

Why `init` instead of `prebuild`: `dist/` and `android/app/src/main/assets/public/` are gitignored, so the web bundle must be built before F-Droid scans the source. This matches the accepted `com.blackbox.app` recipe. `scandelete: node_modules/` keeps third-party code out of the F-Droid source scan.

> **Node.js version note:** Vite 8 requires Node `^20.19 || >=22.12`. Debian trixie (current F-Droid buildserver base) ships Node 20.19+, which satisfies it. If a build VM reports an older `node -v`, pin Node 22 LTS in `sudo` (for example via NodeSource `setup_22.x` or a checksum-verified official Node tarball) before `init`.

## Notes for F-Droid reviewers

- **`MANAGE_EXTERNAL_STORAGE`:** OG is a full local-first file manager and document/media indexer. Android's scoped `READ_MEDIA_*` permissions cannot see PDFs, EPUBs, archives, or other apps' non-media files on Android 11+. The permission is optional and granted only by the user in Android Settings (`Android/data` and `Android/obb` stay OS-restricted).
- **`INTERNET`:** Used strictly for opt-in cover-art/lyrics lookups (off by default in Settings → Online lookup) and the manual **Check for updates** button in Settings → About.
- **No `REQUEST_INSTALL_PACKAGES`:** OG never downloads or self-installs APKs.
- **Existing git history:** `og-v0.2.0-beta.2.apk` was removed from `main` in this prep commit. If F-Droid's submission references a **new tag created after this commit**, the checked-out build tree contains no prebuilt APKs.

## Submission checklist

1. Commit and push the `versionCode 5` bump, `changelogs/5.txt`, and updated recipe to `main`.
2. Tag `v0.2.0` on that commit (so the submitted tag contains `LICENSE`, `fastlane/`, clean `android/build.gradle`, `versionCode 5`, and no root APK).
3. Confirm `CI` and `Build APK` pass on the `v0.2.0` tag.
4. Fork `https://gitlab.com/fdroid/fdroiddata`, add `metadata/com.og.library.yml` from the recipe above, and run `fdroid lint com.og.library`, `fdroid rewritemeta com.og.library`, and `fdroid build com.og.library` (or let GitLab CI test the branch).
5. Open a merge request with the `New App` label, or request inclusion via `https://gitlab.com/fdroid/rfp/issues`.
6. Once F-Droid accepts and publishes OG, replace the "not on F-Droid" notes in `README.md` and `docs/PUBLIC_BETA.md` with the live F-Droid link.
