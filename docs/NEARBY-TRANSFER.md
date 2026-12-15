# OG Nearby Transfer — send files to the phone next to you

Status: waves N1–N3 are built (transport, discovery, Nearby screen). N4
(travelling thumbnails) and N5 (hotspot fallback) are not built. The native side
is compile-checked by CI only and is untested on two real phones.

The idea: two phones with OG on the same Wi-Fi (or on the sender's hotspot)
find each other. The user sends a file and watches it move to the other phone,
then it lands in that library. Two ways in: select files first, or connect first
and pick from the connected screen. The mood is Xender, not a system dialog.

One correction to the original idea: a phone cannot feel a finger drag that ends
on another phone. Screens do not sense touch nearby. So the app finds the other
OG, then the drag becomes a real send with a progress animation. It looks like a
drag to the other phone, but a network handshake runs underneath.

## What this must not break

- **Local only.** No cloud, no account, no relay. Files cross the Wi-Fi link and
  nothing else. This keeps rule zero of OG: nothing leaves the device unless the
  user starts a send.
- **No new third-party SDK.** Platform APIs only. No `play-services-nearby`, no
  Firebase, no analytics. A transfer the user did not start must never happen.
- **No permission creep on the privacy story.** The new runtime permission is
  `NEARBY_WIFI_DEVICES`, needed only for the hotspot fallback and Wi-Fi Direct.
  Plain discovery on the user's own Wi-Fi needs no nearby permission.

## How the two phones find each other

| Layer | Method | Why |
| --- | --- | --- |
| Discovery (primary) | **NSD / mDNS** on the shared Wi-Fi: advertise `_ogshare._tcp` | No permission prompt on Android 13+. Handles more than two devices. `NsdManager` is not on Google's nearby-Wi-Fi permission list, so `NEARBY_WIFI_DEVICES` is not required for it. |
| Discovery (fallback) | **QR code** that carries IP, port and a one-time token | Survives router client isolation, guest Wi-Fi, VLANs and mDNS filtering. This is the Xender/Quick Share trick. |
| Transport (fallback) | **LocalOnlyHotspot** + QR with SSID and passphrase | Works when the two phones share no network. Joining needs Android's own confirm dialog (`WifiNetworkSpecifier`); no app can join silently. |
| Ruled out | **Wi-Fi Direct** as the primary path | Works without Google Play services, but needs `NEARBY_WIFI_DEVICES`, location mode on for discovery, and has known OEM bugs (`setGroupOperatingBand` ignored, failed IP assignment). Keep as a later option. |
| Ruled out | **Google Nearby Connections** | It does discovery and transport for you, but it needs Google Play services, so it breaks on AOSP and adds a dependency. |

Facts that shape the design:

- NSD advertising from the phone that shares its own hotspot is unreliable. There
  are field reports of Android 14 hosts not being discoverable and of `.local`
  resolution failing on the AP host (Google issue 313292273, Chromium 379030058).
  **So when OG runs the hotspot, the QR code is the primary handshake, not mDNS.**
- On Android 13 before T extensions 7, receiving mDNS needs a `MulticastLock`.
  Take the lock while the Nearby screen is open and release it on close.
- Router client isolation blocks every LAN path. Detect it: discovery timeout
  after ~8 s offers "Show a code instead" (QR), not a silent spinner.

## Transport

Raw TCP with a small framed protocol, not HTTP. Reason: cleartext HTTP to a LAN
IP is blocked by default for target API 28+ unless the network security config
allows it, and a self-signed HTTPS server is more code than a framed socket.

- One `ServerSocket` on the receiver, a random high port, advertised through NSD.
- Handshake: 6-digit code shown on both screens, plus a one-time random token.
  The sender must present the token and the code must match, or the receiver
  closes the socket. This blocks the "stranger on the café Wi-Fi" case.
- Frames: `[4-byte length][protobuf or JSON header]`, then raw bytes for the file
  body. Each file gets a SHA-256 checksum in its header and is verified on arrival.
- Chunked with an offset, so a broken send can resume instead of starting again.
- One long-lived connection for a batch. Large socket buffers and
  `FileChannel.transferTo()`.
- `INTERNET` is already declared. Add `ACCESS_NETWORK_STATE`,
  `CHANGE_WIFI_MULTICAST_STATE` (normal permissions, no prompt) and
  `NEARBY_WIFI_DEVICES` (runtime, `neverForLocation`, hotspot path only).

Measured expectations, from public captures, not guesses:

- Same 5 GHz router: about 25–50 MB/s. 1 GB in roughly 40 s.
- Phone hotspot: about 15–25 MB/s on 5 GHz, 4–10 MB/s on 2.4 GHz. On Android
  14/15 the public hotspot API cannot force a band, so plan for the slower case.
- Wi-Fi Direct can be faster, but it is not the baseline.

## Keeping the transfer alive

- A foreground service with type **`connectedDevice`** plus
  `FOREGROUND_SERVICE_CONNECTED_DEVICE`. Google's own guidance names local
  device transfer for this type, and it has no 6-hour cap. `dataSync` is the wrong
  type: on target 35 it is capped at 6 hours per day.
- Start the service from the visible Nearby screen, never in the background.
- Hold a partial wake lock only while bytes move. Release it on finish, cancel
  and error. There is no public Wi-Fi lock on Android 14/15 that forces the radio
  out of power save while the screen is off, so a screen-off transfer may slow
  down. Show that in the UI instead of pretending otherwise.
- Show progress in a notification with a cancel action, like playback does today.

## Screens

Two entry points, one receiver screen.

1. **Files → Share → "Send to nearby OG"** (next to the existing share sheet).
   Files are picked already. The screen lists nearby OG devices with an avatar.
2. **Home or Files → "Nearby"** — connect first. Find a device, pair with the
   code, then pick files from the library inside that screen.
3. **Receive screen**: a big radar with a pulsing ring, "Visible as <phone name>",
   a 6-digit code, and a QR button. It must stay open to be discoverable, and it
   says so: "Keep this open. Other phones only see OG while this screen is up."

Incoming request on the receiver: sender name, file count, total size, and
**Accept / Decline**. Declining closes the connection and tells the sender.
Consent per batch, never silent. This is a deliberate departure from Xender and
SHAREit, which accept automatically once the QR is scanned; a library app that
can push a stranger's files into your storage needs the prompt.

## The animation

Current shipping apps do not fly a file between two phone drawings. Quick Share
and AirDrop draw a **progress ring around the recipient's avatar**; the ring
fills with real progress. SHAREit and Xender use a progress bar with speed and
time left. That is the honest pattern, and it also survives a slow 2.4 GHz link.

So:

- Device avatars sit in a row, the receiving phone glows when connected.
- An arc travels **around** the avatar, driven by transferred bytes over total
  bytes. Never a fixed-duration animation; it must never finish before the file.
- Small thumbnails of the selected files drift from the sender's side **toward**
  the receiving avatar, one per completed file. This gives the "it moved across"
  feeling without lying about progress.
- On completion: a check, then "Sent" under the avatar, and the files appear in
  the receiver's library live (its Files screen shows them land, with the same
  thumbnails fading in).
- Cancelled or failed: the arc turns red, stops where it is, and offers retry.
  Do not snap to empty.

Keep the motion to transform and opacity only, and respect reduced motion: when
the system setting is on, show the ring and the counts, no travelling thumbnails.

## Where the files land

Received files go to `Downloads/OG/Nearby` through the existing MediaStore/SAF
write paths (`saveImage`, `copyToFolder`), then the scanner indexes them, so they
show up in Files, Photos and Music like any other file. Name collisions get a
` (2)` suffix. Nothing is deleted on the sender's side.

## Code shape

| Piece | Path |
| --- | --- |
| Native plugin: NSD, server, client, framing, checksums | `android/app/src/main/java/com/og/library/NearbyTransferPlugin.java` |
| Foreground service for an active batch | `android/app/src/main/java/com/og/library/NearbyTransferService.java` |
| TS bridge and pure protocol helpers | `src/platform/capacitor/nearbyTransfer.ts`, `src/services/nearby/*` |
| Screens | `src/modules/nearby/NearbyScreen.tsx` and children |
| Share-sheet entry | `src/modules/files/` share action |

Tests belong in `src/services/nearby/__tests__/` for the pure parts: code
comparison, frame parsing, checksum verification, name collision, progress
mapping, and the discovery state machine (found, timed out, AP isolated).

## Waves

1. **N1 — transport, no UI.** Plugin: server, client, handshake with code and
   token, one file, checksum. Driven from a hidden debug screen. Check: `tsc`,
   `lint`, `test:run`, `build`. Java compiles in CI only.
2. **N2 — discovery.** NSD advertise and browse, multicast lock, timeout, and the
   "show a code" fallback. Pure state machine with unit tests.
3. **N3 — Nearby screen.** Radar, code, QR, accept/decline, progress ring,
   notification with cancel, foreground service.
4. **N4 — batch, resume and the animation.** Several files, resume after a drop,
   thumbnails travelling to the avatar, landing in the receiver's library.
5. **N5 — hotspot fallback.** LocalOnlyHotspot plus QR with SSID and passphrase,
   `NEARBY_WIFI_DEVICES` prompt, `WifiNetworkSpecifier` join on the other phone.

Each wave ends with the full check (`npx tsc -b --noEmit`, `npm run lint`,
`npm run test:run`, `npm run build`) and an entry in `HANDOFF.md`.

## What cannot be verified here

- There is no Android SDK in the cloud workspace. Every Java change is
  compile-checked by CI in `.github/workflows/build-apk.yml` and is
  **device-unverified** until someone runs it on two phones.
- Real discovery depends on the router. Test on a normal home Wi-Fi, a guest
  Wi-Fi with client isolation, and a phone hotspot. The third case is the one
  most likely to fail.
- Throughput numbers above come from public measurements on other phones. They
  are an expectation, not a promise.

## Sources

- NSD: https://developer.android.com/develop/connectivity/wifi/use-nsd
- Wi-Fi permissions: https://developer.android.com/develop/connectivity/wifi/wifi-permissions
- LocalOnlyHotspot: https://developer.android.com/develop/connectivity/wifi/localonlyhotspot
- Wi-Fi Direct: https://developer.android.com/develop/connectivity/wifi/wifi-direct
- Foreground service types: https://developer.android.com/develop/background-work/services/fgs/service-types
- Android 15 dataSync cap: https://developer.android.com/about/versions/15/behavior-changes-15
- Cleartext config: https://developer.android.com/privacy-and-security/security-config
- NSD on a hotspot host: https://issuetracker.google.com/issues/313292273
- Quick Share ring animation: https://9to5google.com/2024/04/09/quick-share-file-transfer-progress-animation/
- Xender send/receive flow: https://www.xender.com/file_transfer_a2a.html
- SHAREit sender flow: https://www.ushareit.com/help/send-and-receive
- Nearby Connections protocol notes (for contrast): https://github.com/grishka/NearDrop/blob/master/PROTOCOL.md
- LocalSend LAN throughput reports: https://github.com/localsend/localsend/discussions/363
