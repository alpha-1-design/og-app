# Security policy

OG keeps a private library on the device. There is no account, no server-side
data and no telemetry, so a vulnerability usually means one of three things:
unexpected access to local content, a broken lock/vault boundary, or a crash
path that leaks diagnostics.

## Supported versions

| Version | Supported |
| --- | --- |
| `0.2.0` (current) | Yes |
| Earlier builds | No — please update first |

Settings → About shows the exact version and build channel.

## Reporting a vulnerability

**Do not open a public issue for a security problem.** Email
[alphariansamuel@gmail.com](mailto:alphariansamuel@gmail.com?subject=OG%20security%20report)
with:

- A clear description of the boundary that can be crossed
- Steps to reproduce on a device or in the web preview
- OG version, build channel, phone model and Android version
- The impact you actually demonstrated, not a theoretical worst case

Please do not include real library contents. If you need to share a crash file,
say so and we will arrange a private channel.

You should receive an acknowledgement when the report is triaged. There is no
formal response SLA — this is a small project — but privacy and vault issues are
prioritised over cosmetic bugs.

## In scope

- Passphrase lock, auto-lock and biometric bypass
- AES-GCM private vault and key handling
- Screenshot blocking and private lock-screen notifications
- Android permissions, MediaStore deletion and share-target handling
- Crash capture and in-app issue reports leaking content
- Web/Capacitor bridge calls that expose more than the app needs

## Out of scope

- A rooted or compromised device, or someone with the device unlock code
- Files a user chooses to share through Android's own share sheet
- Codec vulnerabilities that live entirely in the operating system
- Third-party services the user explicitly configures for their own AI calls

## Safe bug reports

For non-security bugs, use the issue forms. Prefer **Settings → About → Report
an issue** for crashes: it writes diagnostics locally and lets you decide
whether to send them.

OG is built by [Alpha1 Studio](https://alpha1studio.vercel.app/).
