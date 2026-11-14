# OG Documents Power Roadmap — the private research workstation

For researchers, students, academics. Everything local, no uploads, no mandatory AI.

## Baseline today

Files browser + SAF grants + inspector, hidden-file/duplicate review, vault isolation, share. No in-app reader, annotation, citation, organization rules, or integrity tooling yet.

## Pillar 1 — Document core (read + annotate)

Benchmark: **Librera Reader** (F-Droid) — the feature bar for this layer. Adopt what fits, beat its weak spots.

Borrow directly:
- Formats beyond PDF: EPUB(3) reflowed in a WebView-style renderer (foliate-style), FB2/MOBI/AZW/TXT/RTF/HTML, comics CBZ/CBR, .zip archives of books, ODT/DOCX/DJVU where feasible; first-class RTL support (Hebrew/Arabic/Thai).
- Reader UI: day/night + accent themes, brightness slider, font/margin control, custom CSS override, auto-fit width, vertical-scroll lock, page- or screen-wise navigation, single-page view for two-page scans, tap zones, configurable volume-key paging, reading position persisted everywhere (never lost).
- Library: configurable folder scan, grid/list with generated covers, sort by author/title/series/genre/size/date/path, filters, favourites, recents with progress rings, tags, and **multiple profiles** (separate reader identities/libraries on one device).
- Annotations: movable bookmarks with a floating indicator rendered at the page edge, highlights/underlines (EPUB included), margin comments, drawing on PDF pages, offline dictionary lookup on selection, selection actions (copy/share/translate/search-in-doc/search-web), excerpts saved as quotes into notes.
- Extras worth stealing: Musician's mode (hands-free auto-scroll with speed control — great for scores/lyrics), TTS read-aloud + page-wise TTS recording, RSVP rapid-reading mode, OPDS catalogs as strictly opt-in network shelves, settings import/export, auto-backup of reading session.

Deliberately beat Librera (its reviewer complaints): never lose your page when flipping modes; keep a slim always-visible progress rail instead of a hidden bottom bar; render bookmark/highlight markers on the page itself; annotation popovers must not cover the selected text; pages stay snapped to the viewport (no free-floating page); single obvious way to change page fit.

Our build order:
- In-app PDF reader (offline `pdfjs-dist`): page thumbnails, outline, bookmarks, in-document search, per-document reading progress, the beats-Librera UI rules above.
- Annotations: highlights, underlines, free sticky notes pinned to page regions, margin comments, colour sets; stored as a sidecar next to the file (JSON) and exportable/importable.
- Export annotated page as image/PDF; share a quote into a note.
- Then EPUB + reflowable formats, then the extras (auto-scroll, TTS, RSVP, profiles).

## Pillar 2 — Citations & references (ABNT first)

- Pure TypeScript citation engine with templates: **ABNT NBR 6023**, ABNT NBR 10520 (citations in text), APA, MLA, Vancouver, ISO 690, plus BibTeX/CSL-ish output.
- "Cite this document": pulls title/authors/year/publisher/pages/DOI/URL from file metadata, filename heuristics, or a manual form; copies formatted reference + in-text citation.
- Reference manager: save references, tag/course/collection them, build a formatted bibliography export (TXT/HTML), duplicate detection across references.
- Tests: every template has golden-string tests (this module is the easiest thing to get exactly right).

## Pillar 3 — Whiteboard that feels operated by an assistant — with ZERO AI

Deterministic, rule-based "smart" behaviour:

- Infinite canvas bound to a document (margins mirror page regions) or free-standing; pen, highlighter, eraser, shapes, connectors, text boxes, image paste.
- Snap-to-grid + alignment guides; one-tap "Arrange" (force-directed tidy); auto-group by proximity; connector auto-routing between cards; duplicate cleanup.
- Stroke normalisation: hand-drawn rectangles/arrows/lines snapped to clean geometry via stroke heuristics — no model calls, just geometry.
- Templates: mind map, flowchart, Cornell notes, kanban, weekly planner. Undo journal. Export PNG/SVG/PDF locally.

## Pillar 4 — Insane local folder organization

- Extend the existing When/If/Then rules engine to documents: by type, name pattern, course/project tags, first-page keywords, size, age, duplication across folders; watch-folders with undo journal; alias files across collections without copying; conflict prompts on moves.
- Projects/Courses views: live-query smart folders over the whole library, per-collection activity timeline, pinned references and boards.
- Storage insights: largest files, oldest unopened, broken files, quarantine list.

## Pillar 5 — File integrity, quarantine & hidden content

- Integrity inspector: signature/magic-byte validation per type (PDF header+trailer, ZIP central directory sanity, image/audio/video decodability probes), truncation and zero-byte detection, entropy anomalies (likely encrypted or corrupt), archive ratio heuristics, hash verification against import manifests.
- Quarantine: risky categories flagged automatically — known "no-click" executables (.exe/.bat/.scr/.msi/.apk/.sh/.js on Android), corrupt downloads, double extensions. Moves (never deletes) items into a locked Quarantine collection with per-item reasons; review screen reuses the duplicate-review pattern; restore or destroy with undo.
- Hidden-content inspector: EXIF/metadata dump, embedded attachments (PDF filespec), printable-strings scan, trailing-data-after-EOF report (appended payloads), and an honest steganography hints panel (common artifact heuristics only — presented as evidence, never as certainty).
- Audit log: every scan/quarantine/restore action recorded per file.

## Wow extras

- Read-aloud from PDF via device TTS (plugin later), OCR from on-device models (phase AI), document → note cloning with citation footer, page-level sharing, library-wide "paper trail" timeline.

## Wave order (strictly one at a time)

- D0 core reader + annotations (dependency: `pdfjs-dist`, offline). **DONE 2026-11-14**: `src/services/pdfDocument.ts` (load/render/zoom/find/text), `src/modules/documents/DocumentReader.tsx`, entry via Files -> "Read PDF" or detail-panel "Open reader"; reading position + page marks persist to the item (`readingMarks.ts`). Device bytes: `@capacitor/filesystem` bridge (`readUriBytes`) registered in cap sync.
- D1 citation engine + reference manager. **DONE 2026-11-14**: `src/services/citations.ts` (ABNT/APA/MLA builders with author lists + page refs), Cite panel in the reader (style switch, preview, copy, save deduped into `metadata.citations`).
- D2 whiteboard with deterministic smarts. **DONE 2026-11-14**: `src/services/whiteboardGeometry.ts` (PCA line fit, closed-path detection, circle fit, straight-fraction rectangle test, snapStroke/snapStrokes) + `src/components/notes/WhiteboardCanvas.tsx` (pointer drawing, colors/widths, undo/clear, snap, PNG export). Notes: "New sketch" in the list toolbar and a Sketch button in the editor; strokes persist to `metadata.drawing`.
- D3 rules engine upgrade + Projects views. **DONE 2026-11-14**: rule conditions extended (`extension`, `mime`, `size`, `age` + `gt`/`lt`) with tests; new Projects module (live collections, attention inbox, non-mutating rule previews) registered in the nav.
- D4 integrity/quarantine + hidden-content inspector. **DONE 2026-11-14**: `src/services/integrity.ts` (header signatures, PDF trailer/ZIP EOCD, entropy, trailing-data, printable strings), `src/services/quarantine.ts` (risky-extension/double-extension/corrupt classification, non-destructive Quarantine collection move/restore), Files detail "Inspect" + quarantine actions. Added `archive` item kind.
- D5 extras (TTS/OCR/compare/audit polish). **DONE 2026-11-14**: `src/services/auditLog.ts` (capped append-only per-device log, wired into inspect/quarantine/restore/compare), `src/services/documentCompare.ts` (LCS line diff + Files version-comparison modal), reader read-aloud via `speechSynthesis`. OCR stays explicitly deferred to the on-device-AI phase (no fake cloud OCR).

Each wave: strict ownership brief, frozen contracts, lean rules verbatim, verification commands, honest device-verification notes.
