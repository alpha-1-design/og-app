# OG private beta

OG is in a private, invite-only beta. This is not a public release: it is not on
Google Play or F-Droid, and the APK must not be reposted.

## Where the beta lives

The signed APK is attached to a **published prerelease** in the private
[`alpha-1-design/og-app`](https://github.com/alpha-1-design/og-app) repository.
Only people invited to the repository can open the release or download the asset.

For broad distribution, use the **public beta mirror** at
[`alpha-1-design/og-beta`](https://github.com/alpha-1-design/og-beta/releases/latest).
It contains only the signed APK, checksum, signing fingerprint and public
instructions. Never put source code, private issues or internal docs there.

1. Accept the GitHub invite for `alpha-1-design/og-app`.
2. Open [Releases](https://github.com/alpha-1-design/og-app/releases).
3. Open `v0.2.0-beta.1`.
4. Download `og-v0.2.0-beta.1.apk` and, optionally, the `.sha256` file beside it.

If you cannot see the release, you have not been invited yet — ask Alpha1 Studio
for access rather than requesting a public link.

## Install on Android

**Important: this beta uses a different signing key from the earlier debug
APK.** Android will refuse to install it over a debug build. You must uninstall
the existing OG debug APK first. Uninstalling removes local app data such as
passphrases, notes and library organisation because OG is local-first and there
is no cross-signature migration. Export anything you need before uninstalling.

Then:

1. Open the downloaded APK in Android's file manager.
2. Allow installation from this source when Android asks.
3. Install, then open OG.

On first launch, set your passphrase again. If you use Files, grant OG the
Android "All files access" permission when asked; it is used for the file-manager
 features (browsing, indexing, moving, renaming and deleting local files), not
for uploading them.

## What to test

- Welcome, passphrase setup, lock and fingerprint unlock.
- Home, Notes, Files, Music and Movies navigation.
- Music: queue, drag-down player, lyrics, playlists and lock-screen controls.
- Movies: tap to play, details, subtitles, audio tracks and resume.
- Files: search, filters, gallery grid, previews, OG Trash and deletion.
- Settings: About, privacy controls and "Try our other products".
- Crash reporting: **Settings → About → Report an issue**.

## Feedback

Use **Settings → About → Report an issue** in the app. It attaches a diagnostics
file with version, device, library counts and local crash logs. Titles, file
contents, paths and passphrases are not included. Choose what to send; nothing
leaves the device until you send it.

If OG will not open, email `alphariansamuel@gmail.com` with:

- device model and Android version;
- the exact step that failed;
- a screenshot if useful;
- the `.txt` report from Settings → About if you can still reach it.

Please report one issue per email or GitHub issue, and say that it is the
`v0.2.0-beta.1` signed beta.

## Privacy and limits

- No account, cloud, analytics or telemetry.
- Crash logs stay on the device until you choose to report them.
- Codec support depends on the phone. OG shows an honest placeholder when a
  file cannot be decoded.
- This build is signed with OG's own release key. Future betas must use the same
  key; do not replace it with a debug build.
- Google Play and F-Droid are not part of this beta. Store builds would be
  signed separately.

## Verify the APK

The release asset has a `.sha256` file. On Android or a computer, compare the
APK checksum with it:

```bash
sha256sum -c og-v0.2.0-beta.1.apk.sha256
```

The signing certificate fingerprint for this beta is:

```text
SHA-256: 7A:10:8E:EA:0E:75:39:78:87:E4:C0:65:F1:D6:86:8C:F7:78:11:E7:5F:E7:8E:68:1E:74:31:46:99:46:84:9C
```

If the fingerprint or checksum does not match, do not install the APK.

## For maintainers

- The repository stays private until public release is approved.
- Keep `og-app` private and invite only the collaborators who should see internal releases.
- The public mirror `alpha-1-design/og-beta` is the only approved public surface. Keep it downloads/docs only; source code stays in `og-app`.
- Remove a tester's repo access to revoke their download access.
- The release keystore lives in GitHub repository secrets, never in Git.
- If a keystore or secret leaks, rotate the signing key before any public
  release and tell testers to uninstall the old build.
