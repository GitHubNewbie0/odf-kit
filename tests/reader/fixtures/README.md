# Reader Test Fixtures

This folder holds input documents for the ODT reader test suite (`tests/reader/`). It also defines the **fixture convention** for the reader: where inputs come from, which style to use for which kind of test, and how every binary fixture is kept documented rather than opaque.

The goal is that a reviewer — or a bug reporter reading the test that closes their issue — can understand exactly what a test feeds in and why, without unzipping a black box.

## The three fixture tiers

> **Superseded in part.** The "pick the lowest tier" hierarchy below is
> replaced by the fit-for-purpose criteria in `test-fixture-strategy-plan.md`:
> each test uses the input type that actually tests what it claims to test,
> with no type ranked above another. The rules for real `.odt` fixtures
> (minimal, named producer, index row, recipe) are unchanged and still apply.

Reader tests draw their input from one of three sources. Pick the **lowest tier** **that faithfully exercises the behavior under test** — real documents first.

### 1. Real `.odt` files — the default for parser and reader behavior

A real `.odt`, produced by an actual editor (LibreOffice Writer first, optionally Word or Google Docs for cross-producer coverage), committed to this folder and read through `readOdt(readFileSync(...))`.

Use this tier for anything that tests how the reader handles **what real producers** **emit**: structure parsing, style resolution, lists, tables, cell content, tracked changes, headers/footers, and every regression that originated from a real file.

This is the default. If a real document can express the case, use one.

### 2. Hand-built model objects — renderer unit tests

A `BodyNode\[\]` (or fragment thereof) constructed directly in the test file and passed to `renderOdtHtml`. No parsing involved.

Use this tier **only** to test the renderer in isolation — given a known model, assert the HTML. It is the right tool for `html-renderer.test.ts`, because it pins renderer output without dragging the parser into the assertion. It is the wrong tool for anything that claims to test _reading_, because a hand-built model can describe a structure the parser would never actually produce.

### 3. Inline `content.xml` strings — surgical edge cases

An XML string embedded in the test, parsed in place.

Reserved for edge cases that are **awkward or impossible to author in a real editor**, or where the precise XML must sit visibly next to the assertion. Use sparingly: hand-written XML carries the realism risk described below, so prefer a real `.odt` whenever one can express the case.

## Why real documents are the default

The reader's whole job is to read what real applications write. Hand-authored input tends to be _too clean_ — tidy style names, no producer quirks, no surprises — and clean input hides exactly the bugs that real input triggers.

Two concrete examples from this project:

- **Lists inside table cells were silently dropped** (the bug that motivated this convention). It was reported with a real LibreOffice file. An idealized inline `content.xml` written from memory would likely have _passed_, because it would not reproduce whatever the real cell structure exercised.

- **`htmlToOdt` silently produced empty output** on standard HTML5. Prettier-formatted input happened to parse and worked; real-world input failed. Clean test input would have masked it indefinitely.

Same lesson both times: **a fixture that didn't come from a real producer can pass** **while the real document fails.** So real `.odt` files are the default, and the burden is on the author to justify dropping to inline XML.

## Rules for a real `.odt` fixture

1. **Minimal.** Trim to the smallest document that still exercises the behavior. Delete unrelated content, styles, and pages.

2. **From a named real producer.** Generate it in LibreOffice Writer (or another real editor). Do not hand-assemble the ZIP — that defeats the point of this tier.

3. **Documented in the index below.** Every committed `.odt` gets a row recording its producer, version, contents, and how to regenerate it.

4. **Descriptive name.** Kebab-case, named for what it contains: `list-in-cell.odt`, `nested-table-in-cell.odt`.

5. **Optional legibility companion.** For structurally interesting fixtures, you may commit the extracted `content.xml` alongside as `\<name\>.content.xml` so the structure is readable in a diff without unzipping. The `.odt` remains the source of truth the test reads; the companion is documentation only.

**Exception: a script-built hostile input.** A hostile input built by a script, which no office suite can write, is exempt from rule 2 and from the rule below that every fixture can be reproduced from scratch: it is kept as bytes, with its sha256, and is marked script-built in the index.

## Provenance & regeneration

Every real fixture records enough to **reproduce it from scratch**, so the binary is never a mystery and can be regenerated if a future editor version changes its output.

Each index entry records:

- **Producer + version** — e.g. "LibreOffice Writer 25.8.x".

- **Contents** — one line on what the document holds.

- **Recipe** — the steps to recreate it in that editor.

## Regression fixtures vs. smoke fixtures

- **Regression fixtures** are minimal, self-generated, and the primary assertion target. They are what the test suite checks against. Provenance is fully under our control.

- **Smoke fixtures** are reporter-supplied files kept for informal end-to-end confirmation (e.g., "the exact file from the issue now converts"). They are valuable for realism but carry provenance we don't own, so they are **not** the primary assertion target and are clearly marked as smoke material in the index. A minimal self-generated regression fixture always backs the actual assertions.

## Fixture index

| File                                                                | Producer                                                                | Contents                                                                                                                                                                                     | Type       |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `alignment-ltr.odt`                                                 | LibreOffice Writer 26.2.5.2 (x86_64)                                    | Three paragraphs, left / centre / right aligned, default direction.                                                                                                                          | regression |
| `alignment-rtl.odt`                                                 | LibreOffice Writer 26.2.5.2 (x86_64)                                    | Four right-to-left paragraphs (one intentionally blank): default alignment, blank, explicit right, explicit left.                                                                            | regression |
| `xss-attr-breakout-ghsa3cgg.odt`                                    | Reporter's Python `zipfile` script — **not an office suite**            | **LIVE XSS PAYLOAD — never upload to the online validator.** A `fo:color` value carrying a `"`, which broke out of `style="…"` into an `onmouseover` handler. GHSA-3cgg-c5pp-57h6.           | smoke      |
| `xss-markup-injection-ghsa3cgg.odt`                                 | Reporter's Python `zipfile` script — **not an office suite**            | **LIVE XSS PAYLOAD — never upload to the online validator.** Same breakout, injecting `<img src=x onerror=…>` as a sibling element. GHSA-3cgg-c5pp-57h6.                                     | smoke      |
| `xss-markup-injection-ghsa3cgg.ods`                                 | Reporter's Python `zipfile` script — **not an office suite**            | **LIVE XSS PAYLOAD — never upload to the online validator.** The markup-injection payload through the ODS renderer's cell style attribute. GHSA-3cgg-c5pp-57h6.                              | smoke      |
| `text-box-frame-libreoffice.odt`                                    | LibreOffice Writer 26.2.5.2 (x86_64)                                    | One paragraph-anchored `draw:frame` wrapping a `draw:text-box`. The #94 defect case, from the producer that actually emits it.                                                               | regression |
| `text-box-custom-shape-docx-roundtrip.odt`                          | LibreOffice Writer 26.2.5.2 (x86_64), via its own `.docx` filter        | The same text box after a round trip through `.docx`, which LibreOffice brings back as `draw:custom-shape`, not `draw:frame`. Guards the path that already worked.                           | regression |
| `text-box-custom-shape-docx-roundtrip-source.docx`                  | LibreOffice Writer 26.2.5.2 (x86_64), Save As → _Word 2010–365 (.docx)_ | The recorded input to the row above's recipe. **Backs no assertions; nothing reads it.** Committed because the recipe's output depends on the LibreOffice version that ran it.               | provenance |
| `frame-embedded-object-then-image-libreoffice.odt`                  | LibreOffice Writer **26.8.0.3** (x86_64)                                | One `draw:frame` holding **two** content children in document order: `draw:object` (an embedded spreadsheet) then its replacement `draw:image`. The T3 evidence for §10.4.1's ordering rule. | regression |
| `empty-cells-libreoffice.ods`                                       | LibreOffice Calc **26.8.0.3** (x86_64)                                  | One sheet: an empty row, a data row, and a row ending in empty cells. T3 evidence that LibreOffice writes empty cells with no `office:value-type`. **No test reads it yet.**                 | regression |
| `line-height-test.odt`                                              | LibreOffice Writer **26.8.1.1** (x86_64)                                | Named styles pairing an inherited `fo:line-height` or `style:line-height-at-least` with a different line-height attribute on the child. T3 basis of D106-1 (#106).                           | regression |
| `line-height-inherit-2.odt`                                         | LibreOffice Writer **26.8.2.2** (x86_64)                                | At-least and line-spacing, each inherited under a child that sets the other. T3 basis of D106-1 (#106).                                                                                      | regression |
| `line-height-inherit-3.odt`                                         | LibreOffice Writer **26.8.2.2** (x86_64)                                | An inherited `style:line-spacing` under a child `fo:line-height` percent, and under a child `fo:line-height` length. T3 basis of D106-1 (#106).                                              | regression |
| `parent-cycle-<family>-<shape>-<order>.odt` (15 files)              | Script-built — **not an office suite**                                  | Four common styles whose `style:parent-style-name` references form a cycle, or lead into one. The inputs of the pairs below.                                                                 | regression |
| `parent-cycle-<family>-<shape>-<order>-libreoffice.fodt` (15 files) | LibreOffice Writer **26.8.3.1** (x86_64), headless                      | LibreOffice's output of the input of the same name. T3 basis of DS4-10.                                                                                                                      | regression |

**`alignment-ltr.odt`**

- **Producer:** LibreOffice Writer 26.2.5.2 (x86_64)

- **Contents:** Three single-line paragraphs, aligned left, centre, and right respectively. Establishes what LibreOffice writes for explicit alignment in a left-to-right document — `fo:text-align="left" | "center" | "right"`, never `start`/`end`.

- **Recipe:** New Writer document → type three short lines → select each in turn and apply Left / Centre / Right alignment from the Formatting toolbar → Save As `.odt`.

- **Type:** regression

**`alignment-rtl.odt`**

- **Producer:** LibreOffice Writer 26.2.5.2 (x86_64)

- **Contents:** Four right-to-left paragraphs (one blank) — the first at default alignment, the second explicitly right-aligned, the third explicitly left-aligned. The first is the load-bearing case: LibreOffice writes `style:writing-mode="rl-tb"` and _no_ `fo:text-align` at all, so direction alone carries the alignment. A reader that ignores writing-mode renders it left-aligned without having dropped any alignment value. The third proves direction and alignment are orthogonal.

- **Recipe:** Tools → Options → Language Settings → Languages → enable **Complex text layout** (this is what exposes the paragraph direction controls; without it the case cannot be authored). New Writer document → type three short lines → set each to right-to-left via Format → Paragraph → Alignment tab → Text direction → _Right-to-left_ → leave the first paragraph's alignment untouched, set the second to Right and the third to Left → Save As `.odt`.

- **Type:** regression

**Smoke fixtures — abdulrahman-103's `khutba.html` / `khutba.odt`** (issue reporter's files from #81/#82): kept for end-to-end confirmation that the reported documents now convert with direction preserved. Smoke only; `alignment-rtl.odt` backs the assertions.

**Planned inaugural fixture — `list-in-cell.odt`**

- **Producer:** LibreOffice Writer (26.2.3.2 (x86_64))

- **Contents:** A single table whose cell contains a two-item bulleted list, plus the related block-in-cell cases (a heading in a cell, a cell with two paragraphs, a nested table in a cell) so one minimal real document covers the full root-cause fix.

- **Recipe:** New Writer document → insert a table → in a cell, type two lines and apply the bullet List style → in another cell apply a Heading paragraph style → in another cell press Enter to create two paragraphs → in another cell insert a small table → delete all other content → Save As `.odt`. Record the LibreOffice version in this row.

- **Type:** regression

**Smoke fixture — wheymann's `Bullet-Test.odt`** (issue reporter's file): kept for end-to-end confirmation that the originally reported document now converts. Smoke only; the `list-in-cell.odt` regression fixture backs the assertions.

**Smoke fixtures — Pethu Kannan G's XSS proof-of-concepts** (`xss-attr-breakout-ghsa3cgg.odt`, `xss-markup-injection-ghsa3cgg.odt`, `xss-markup-injection-ghsa3cgg.ods`)

> **⚠ These three files contain live XSS payloads.** Never upload them to the OASIS ODF Toolkit online validator, or to any other hosted service — content leaves the machine. Do not pick them up for unrelated tests.

- **Producer:** the reporter's Python `zipfile` generator script — **not an office suite.** The script writes `mimetype`, `META-INF/manifest.xml`, and `content.xml` into the package directly. This is recorded explicitly because a previous mislabelling of a reporter's file as office-suite output cost roughly an hour; the ZIP is hand-assembled and fails rule 2 for real fixtures by construction.

- **Contents:** a single styled run per file, where the style value carries a `"`. In `xss-attr-breakout-ghsa3cgg.odt` the quote terminates `style="…"` and adds an `onmouseover` handler to the same tag. Both `xss-markup-injection-*` files escape the tag entirely and inject a sibling `<img src=x onerror=…>` — the `.odt` through the ODT renderer, the `.ods` through the ODS renderer's cell style attribute.

- **Recipe:** none — not reproducible in an editor. No editor UI exposes an `fo:color` containing a quote, which is why this case cannot be authored as a real document at all (Q2, `test-fixture-strategy-plan.md` §2).

- **Provenance:** reported 2026-09-06 by Pethu Kannan G under GHSA-3cgg-c5pp-57h6; files received 2026-09-12. Fixed in v0.14.2.

- **Type:** smoke. **These files back no assertions.** They confirm end-to-end that the reported documents now convert safely. The assertions are carried by `tests/odt/to-html.test.ts` and `tests/ods/to-html.test.ts`, which use hand-built models per Q1 — the defect is in the renderers' string construction, downstream of parsing, so a real file would drag the parser into an assertion that is not about the parser.

**`text-box-frame-libreoffice.odt`** — the #94 defect case

- **Producer:** LibreOffice Writer 26.2.5.2 (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.2.5.2$Windows_X86_64 LibreOffice_project/cd7284b4cbbfeb507e630c1aac019f4157393acb`.

- **Contents:** A single paragraph holding one frame, and nothing else:

  ```
  text:p > draw:frame[text:anchor-type="paragraph"] > draw:text-box > text:p
  ```

  The inner text is `This is a text box saved as odt.` Before #94 the reader discarded the frame whole, because it holds no `draw:image`, and the paragraph read as empty. This fixture is the T3 evidence that a real producer emits the structure — the issue reporter attributed it to LibreOffice's DOCX import, and that attribution is wrong (see the companion fixture below); the mechanism is LibreOffice's own native save.

- **Recipe:** New Writer document → Insert → Text Box → drag a box on the page → type one line inside it → Save As `.odt` (ODF Text Document). No other content, no manual styling.

- **Provenance:** authored 2026-09-19 by Scott, in the course of diagnosing #94. Received as `test box saved as odt.odt`; renamed to the kebab-case convention on commit, bytes unchanged (MD5 `a85a57e918e2e85b6483ae60a92d4621`, 9,571 bytes, verified identical to the source after copying).

- **Also recorded:** the file declares `office:version="1.4"`. Current LibreOffice writes ODF 1.4 by default — a data point for the format-authority target, not for this fixture's purpose.

- **Type:** regression

**`text-box-custom-shape-docx-roundtrip.odt`** — the control

- **Producer:** LibreOffice Writer 26.2.5.2 (x86_64), Windows — same build, same `meta:generator` string as above. The document reached `.odt` through LibreOffice's own `.docx` filter and back, so the _shape_ of its content is set by that round trip rather than by a native save.

- **Contents:** A single paragraph holding one shape, and nothing else:

  ```
  text:p > draw:custom-shape[text:anchor-type="char"]
             > text:p
             > draw:enhanced-geometry[draw:type="ooxml-rect"]
  ```

  The inner text is `This is a text box.` This path **already worked** before #94: `draw:custom-shape` has no case in `parseSpans`, so it falls to the `default:` branch and its text is picked up by the unknown-element recursion. The fixture guards that, and it is the evidence for the correction owed to the reporter — a Word text box arriving via `.docx` does not become `draw:text-box`, so the mechanism in the issue is misattributed even though the defect is real.

- **Recipe:** the same text box as the fixture above → Save As → _Word 2010–365 (.docx)_ (the filter whose name the received file carried) → convert that `.docx` back to `.odt` with LibreOffice headless:

  ```powershell
  Start-Process -FilePath "C:\Program Files\LibreOffice\program\soffice.exe" -ArgumentList @(
    "--headless","--norestore",
    "-env:UserInstallation=file:///C:/Temp/lo-conv",
    "--convert-to","odt",
    "--outdir","<outdir>",
    "<path to .docx>"
  ) -Wait -NoNewWindow
  ```

  **The array form is load-bearing.** The plain `& soffice --headless …` form fails _silently_ when the path contains spaces — no output, no error, no file.

- **Provenance:** authored and converted 2026-09-19 by Scott, in the course of diagnosing #94. Received as `Word 2010-365.odt`; renamed to the kebab-case convention on commit, bytes unchanged (MD5 `7fb9c4a48bbaa9e170e90f3adf6ffbf2`, 10,481 bytes, verified identical to the source after copying). The `.docx` this was converted from is committed beside it as `text-box-custom-shape-docx-roundtrip-source.docx` — see the entry below for why.

- **Also recorded:** this file too declares `office:version="1.4"`.

- **Type:** regression

**`text-box-custom-shape-docx-roundtrip-source.docx`** — the recipe's recorded input

- **This file backs no assertions and nothing reads it.** It is provenance for the `.odt` beside it, not evidence about odf-kit's DOCX reader, which is why it lives here rather than in a DOCX fixtures directory.

- **Why it is committed at all:** the recipe above is **version-dependent**. Anyone can author a text box and export it, but a later LibreOffice may export differently — and then following the recipe regenerates _a_ `.docx`, not _the_ `.docx` whose conversion we cite. The claim that LibreOffice's DOCX filter brings a text box back as `draw:custom-shape` rather than `draw:text-box` is stated publicly in #94, so the input that claim rests on belongs in version control. Keeping the recipe's input next to the recipe's output is the whole point; separating them would leave a reproducible-looking recipe whose starting conditions had quietly moved.

- **Producer:** LibreOffice Writer 26.2.5.2 (x86_64), Windows, via Save As → _Word 2010–365 (.docx)_ — the filter whose name the received file carried.

- **Provenance:** authored 2026-09-19 by Scott. Received as `Word 2010-365.docx`; renamed to the kebab-case convention on commit, bytes unchanged (MD5 `cde57a8a42f055b1e0d3bb405a433aeb`, 5,867 bytes, verified identical to the source after copying).

- **Type:** provenance — not a fixture tier. No test loads it.

**`frame-embedded-object-then-image-libreoffice.odt`** — two renditions, preferred first

- **Producer:** LibreOffice Writer **26.8.0.3** (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.8.0.3$Windows_X86_64 LibreOffice_project/bce0998afefdbc355585ca324285661a2170ba77`. **Note the version:** every other fixture here is 26.2.x. This one is a later build, and that is a feature of the evidence rather than an inconsistency — see "Why the version matters" below.

- **Contents:** three empty paragraphs, then one paragraph holding one frame with **two content children**:

  ```
  text:p > draw:frame[draw:name="Object1", text:anchor-type="char",
                      svg:width="9.033cm", svg:height="2.26cm"]
             > draw:object[xlink:href="./Object 1"]
             > draw:image[xlink:href="./ObjectReplacements/Object 1"]
  ```

  The body text is `Typing a line of text before the OLE object, which is a spreadsheet.`

  `./Object 1` is a real ODF sub-document — manifest media type `application/vnd.oasis.opendocument.spreadsheet`, four parts (`content.xml`, `styles.xml`, `settings.xml`, `manifest.rdf`). `./ObjectReplacements/Object 1` is 409 bytes with media type `application/x-openoffice-gdimetafile;windows_formatname="GDIMetaFile"`.

- **What it is evidence of.** This is the only fixture in the corpus whose frame holds more than one rendition, and the order is the point. ODF 1.4 Part 3 §10.4.1: _"The order of content elements reflects the document author's preference for rendering, with the first child element being preferred."_ LibreOffice writes the object first and the raster replacement second, deliberately — its export filter comments the decision at `xmloff/source/text/txtparae.cxx` as _"put preferred image first above, followed by fallback here"_ (fdo#62461). Before this fixture the ordering rule rested on reading that source; it now rests on a file.

  It is also the T3 case for **skipping an unsupported rendition**: `draw:object` is one of the eight permitted representations and odf-kit has no branch for it, so the reader passes over child 1 and renders child 2. That path had no producer evidence at all.

- **What it does NOT prove, and the two defects it found.** The fixture is evidence about _selection_, and selection is the only part that currently works. Reading it produced an `ImageNode` with the frame's geometry — and with **no bytes and no media type**:

  1. `data` is empty. `readOdt` collects image bytes only from ZIP entries under `Pictures/` (`parser.ts:1777–1781`); this replacement lives at `ObjectReplacements/Object 1`, so its 409 bytes are never collected.
  2. `mediaType` is absent. The manifest is authoritative and does carry it, but the lookup (`parser.ts:961–963`) uses the raw `xlink:href`, which LibreOffice writes as `./ObjectReplacements/Object 1`. The leading `./` is never stripped, so the manifest key misses. Ordinary images escape this because LibreOffice writes their hrefs as `Pictures/…` with no prefix — which is why it had never surfaced.

  Both are **pre-existing**, neither is caused by the §10.4.1 change, and both are **recorded, not fixed** — each is an unmade decision about where href normalisation and package-entry collection belong. The T3 test pins both, so a later fix is a visible change rather than a silent one.

  Separately: the replacement is a **GDI metafile**, not a PNG or JPEG. Even once the bytes and type are wired up, what a caller receives is something no browser can render. Selecting it is correct per §10.4.1 — it is the first child we support — but handing that back with nothing said about it is a disclosure gap of its own.

- **Recipe** (verbatim, as run): new Writer document → type `Typing a line of text before the OLE object, which is a spreadsheet.` → Insert → OLE Object → _Create new_ → **LibreOffice Spreadsheet** → click outside the object to deselect → Save As `.odt` (ODF Text Document). No manual styling. The three empty paragraphs preceding the frame are Writer's own, not authored.

- **Why the version matters.** LibreOffice's replacement-image behaviour is version-conditional. On `master` (read 2026-09-26 at `f894152`) `_exportTextGraphic` gained a `bSkipSvgFallback` guard that drops the fallback for SVG at ODF ≥ 1.4; the 26.2.5 branch has no such guard. The object-replacement path this fixture exercises is a different one and is not affected by that guard — but the general lesson holds: following this recipe on a different build may produce a different child count. The producer version is therefore load-bearing, and 26.8.0.3 is what produced these bytes.

- **Provenance:** authored 2026-09-26 by Scott, to close the evidence gap that `state93` §A4 identified. Received as `ole test.odt` in the internal repo; renamed to the kebab-case convention on commit, bytes unchanged (MD5 `fe5cffb74962ecaa6fd09f1e06a27571`, 16,062 bytes, verified identical to the source after copying). Inspected by unzipping a copy **in memory** — never opened in an editor, no `.~lock.*` present.

- **Also recorded:** declares `office:version="1.4"`, and the manifest carries `manifest:version="1.4"` on the root and on `Object 1/`.

- **Type:** regression

**`empty-cells-libreoffice.ods`** — how a real producer writes empty cells

- **Producer:** LibreOffice Calc 26.8.0.3 (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.8.0.3$Windows_X86_64 LibreOffice_project/bce0998afefdbc355585ca324285661a2170ba77`.

- **Contents:** `Sheet1`, four declared columns (`table:table-column table:number-columns-repeated="4"`), three rows:

  ```
  row 1  <table:table-cell table:number-columns-repeated="4"/>
  row 2  three string cells, then one float cell (1234)
  row 3  one string cell, then <table:table-cell table:number-columns-repeated="3"/>
  ```

- **What it is evidence of.** LibreOffice writes empty cells as `<table:table-cell table:number-columns-repeated="N"/>`, with **no `office:value-type`**, both for a whole empty row (row 1) and for empty cells after data (row 3). This is the T3 evidence for the LEAD on ODF 1.4 Part 3 §19.389, _"The value type of each of these elements shall be specified"_: whether an empty cell without `office:value-type` conforms. It is evidence of producer practice only; it does not settle the T2 question. Row 1 also matches the empty-row encoding of LEAD 1 decision 2: one cell repeated across the declared columns.

- **Recipe:** not recorded. The file was made by hand in LibreOffice Calc; the steps were not written down at the time.

- **Provenance:** authored 2026-10-21 by Scott in LibreOffice Calc. Received as `empty cell test.ods`; renamed to the kebab-case convention on commit, bytes unchanged (MD5 `90972d500f612875870110ab15eea7fd`, 9,520 bytes, verified identical to the source after copying). Inspected by unzipping a copy **in memory**: never opened in an editor.

- **Also recorded:** declares `office:version="1.4"`.

- **Type:** regression. **No test reads it yet.** It is committed as evidence for the §19.389 LEAD, ahead of the tests that will use it.

**The line-height fixtures** — `line-height-test.odt`, `line-height-inherit-2.odt`, `line-height-inherit-3.odt` (#106, reported by lroder)

What the three are evidence of, together. ODF 1.4 Part 3 §20.204 gives `fo:line-height` precedence over `style:line-height-at-least` and `style:line-spacing` only "in the same element", and §20.317 and §20.318 say nothing about inheritance. The spec is therefore silent on what a child style that sets one of the three does to a different one it inherits. These files are LibreOffice's answer, measured: each pairs an inherited attribute with a different attribute set by the child, and in every pairing LibreOffice's own PDF export lays the child out by the child's attribute alone. That is the T3 basis of canon D106-1: the three attributes inherit as a single setting, and the nearest style that sets any of them supplies it. Font in all three: 12pt Liberation Serif, from the default paragraph style; no style in a measured chain sets `fo:font-size`.

Line gaps were measured on 2026-11-13 from each file's own `writer_pdf_Export`, by the LibreOffice build that wrote it, reading baselines from the PDF content streams (the #106 line-height first pass, §T3, §T3-2, §T3-3 and §8.7).

**`line-height-test.odt`**

- **Producer:** LibreOffice Writer 26.8.1.1 (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.8.1.1$Windows_X86_64 LibreOffice_project/bf6ef2662401c7d6dce671ab4deb26ee0af3a7c1`.

- **Contents:** named styles in `styles.xml`, and the paragraphs that use them (`content.xml` order: `Text_20_body`, `P1` (empty), `Child`, `Child` (empty), `PropChild`, `P2` (empty), `LeadingChild`):

  | Style           | Parent          | Line-height attribute it sets          | Gap (pt) |
  | --------------- | --------------- | -------------------------------------- | -------- |
  | `Text_20_body`  | `Standard`      | `fo:line-height="300%"`                | 41.4     |
  | `Child`         | `Text_20_body`  | `style:line-height-at-least="0.101cm"` | 13.8     |
  | `AtLeastParent` | `Standard`      | `style:line-height-at-least="1.499cm"` | —        |
  | `PropChild`     | `AtLeastParent` | `fo:line-height="100%"`                | 13.8     |
  | `LeadingChild`  | `Text_20_body`  | `style:line-spacing="0cm"`             | 13.8     |

  `P1` and `P2` are automatic styles in `content.xml` with parents `Standard` and `Child`; neither sets a line-height attribute. `Text_20_body` also sets `fo:margin-bottom="0.247cm"`, which `Child` inherits.

- **What it is evidence of:** `Child` and `LeadingChild` do not take their parent's `300%`. `PropChild` does not separate the two readings, because §20.204's same-element precedence gives the same result.

- **Recipe:** not recorded beyond the table above.

- **Provenance:** Scott's own document, authored in LibreOffice Writer; the second version of `line-height-test.odt` (four paragraphs with text), the first being superseded (state179 ruling 16). Created 2026-11-01 per `meta:creation-date`. Copied byte-identical from `C:\dev\odf-kit-scratch\issue-106\input\`; SHA-256 `782ce26c4e633e718899ed0d6a4ccba48f4231b6db7771986a305cf100227bf3`, 26,205 bytes, verified identical to the source after copying and equal to canon D106-1. Inspected by unzipping a copy: never opened in an editor.

- **Type:** regression

**`line-height-inherit-2.odt`**

- **Producer:** LibreOffice Writer 26.8.2.2 (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.8.2.2$Windows_X86_64 LibreOffice_project/9dea406ab7695df6325b11b0e19fdca8db4b7276`.

- **Contents:** (`content.xml` order: `AtLeastBase`, `P1` (empty), `LeadingOverAtLeast`, `P2` (empty), `LeadingBase`, `P2` (empty), `AtLeastOverLeading`)

  | Style                | Parent        | Line-height attribute it sets          | Gap (pt) |
  | -------------------- | ------------- | -------------------------------------- | -------- |
  | `Standard`           | none          | `style:line-height-at-least="1.499cm"` | —        |
  | `AtLeastBase`        | `Standard`    | none                                   | 42.5     |
  | `LeadingOverAtLeast` | `AtLeastBase` | `style:line-spacing="0.499cm"`         | 27.95    |
  | `LeadingBase`        | `Standard`    | `style:line-spacing="1cm"`             | 42.15    |
  | `AtLeastOverLeading` | `LeadingBase` | `style:line-height-at-least="0.801cm"` | 22.7     |

  `P1` and `P2` are automatic styles with parent `Standard`; neither sets a line-height attribute. The file also holds LibreOffice's stock styles (`Heading`, `Text_20_body` with `fo:line-height="115%"`, `List`, `Caption`, `Index`), which no paragraph uses.

- **What it is evidence of:** each of at-least and line-spacing, set on a child, displaces the other inherited from a parent (`LeadingOverAtLeast`, `AtLeastOverLeading`).

- **Recipe** (as given by Scott): new Writer document. Paragraph style `AtLeastBase` (parent Default Paragraph Style), line spacing "At least" 1.5 cm. Style `LeadingOverAtLeast`, inheriting from `AtLeastBase`, line spacing "Leading" 0.5 cm. Style `LeadingBase` (parent Default Paragraph Style), "Leading" 1 cm. Style `AtLeastOverLeading`, inheriting from `LeadingBase`, "At least" 0.8 cm. Four paragraphs, one in each style, each wrapping to three lines or more. Save as ODF Text; close LibreOffice.

- **The file differs from the recipe in one respect:** as saved, the at-least value sits on `Standard` (Default Paragraph Style) and `AtLeastBase` sets nothing, so `AtLeastBase` inherits it. The file is the evidence; the recipe is recorded as given.

- **Provenance:** authored 2026-11-13 by Scott, in LibreOffice Writer 26.8.2.2 on Windows, for the line-height unit, to measure the inheritance pairings `line-height-test.odt` does not show (canon D106-1). Copied byte-identical from `C:\dev\odf-kit-scratch\issue-106\input\`; SHA-256 `4bffed6bad58d9e94e42b68185220df4b1c5d62598b606dc80ea911fdf8fc023`, 25,375 bytes, verified identical to the source after copying and equal to canon D106-1. Inspected by unzipping a copy: never opened in an editor.

- **Type:** regression

**`line-height-inherit-3.odt`**

- **Producer:** LibreOffice Writer 26.8.2.2 (x86_64), Windows. `meta:generator` intact and read before the file was touched: `LibreOffice/26.8.2.2$Windows_X86_64 LibreOffice_project/9dea406ab7695df6325b11b0e19fdca8db4b7276`.

- **Contents:** (`content.xml` order: `LeadingParent`, `Standard` (empty), `PropOverLeading`, `Standard` (empty), `FixedOverLeading`; no paragraph automatic styles)

  | Style              | Parent          | Line-height attribute it sets | Gap (pt) |
  | ------------------ | --------------- | ----------------------------- | -------- |
  | `Standard`         | none            | none                          | —        |
  | `LeadingParent`    | `Standard`      | `style:line-spacing="1cm"`    | 42.15    |
  | `PropOverLeading`  | `LeadingParent` | `fo:line-height="200%"`       | 27.6     |
  | `FixedOverLeading` | `LeadingParent` | `fo:line-height="0.801cm"`    | 22.7     |

  The stock styles are as in `line-height-inherit-2.odt`, with an empty `Standard`.

- **What it is evidence of:** a child `fo:line-height`, percent or length, displaces an inherited line-spacing.

- **Recipe** (as given by Scott): new Writer document. Paragraph style `LeadingParent` (parent Default Paragraph Style), line spacing "Leading" 1 cm. Style `PropOverLeading`, inheriting from `LeadingParent`, "Proportional" 200%. Style `FixedOverLeading`, inheriting from `LeadingParent`, "Fixed" 0.8 cm. Three paragraphs, one in each style, each wrapping to three lines or more. Save as ODF Text; close LibreOffice. The saved file matches the recipe.

- **Provenance:** authored 2026-11-13 by Scott, in LibreOffice Writer 26.8.2.2 on Windows, for the line-height unit, to measure the inheritance pairings `line-height-test.odt` does not show (canon D106-1). Copied byte-identical from `C:\dev\odf-kit-scratch\issue-106\input\`; SHA-256 `449b24fcc7b37da8404717d9036a5aab92e8ee87f78c83e592a3db5e6a166414`, 20,432 bytes, verified identical to the source after copying and equal to canon D106-1. Inspected by unzipping a copy: never opened in an editor.

- **Type:** regression

**The parent-cycle pairs** — 15 inputs `parent-cycle-<family>-<shape>-<order>.odt` and LibreOffice's 15 outputs of them, `parent-cycle-<family>-<shape>-<order>-libreoffice.fodt`

What the pairs are evidence of, together. ODF 1.4 Part 3 §16.2 and §19.510 say how a style inherits from its parent and that the parent "shall exist"; they say nothing about `style:parent-style-name` references that form a cycle. These files are LibreOffice Writer's answer: in each cycle it drops the link of the member defined last and keeps every other link. That is the T3 basis of DS4-10. The test reads only the outputs' `style:parent-style-name` attributes (DS4-22): LibreOffice writes lengths again in its own form (`0.11in` becomes `0.1098in`) and adds attributes of its own, so properties are not compared.

- **Families** (`<family>`): `paragraph`, `text`, `graphic`. Style names carry the family's prefix: `PA` to `PD`, `TA` to `TD`, `GA` to `GD`.

- **Shapes** (`<shape>-<order>`; the order is that of the `style:style` elements in `office:styles`). Every `style:parent-style-name`, before and after, the same in all three families:

  | Shape and definition order | Input links        | LibreOffice's output links | Link dropped |
  | -------------------------- | ------------------ | -------------------------- | ------------ |
  | `ring4-abcd`               | A→B, B→C, C→D, D→A | A→B, B→C, C→D, D none      | D            |
  | `ring4-dcba`               | D→A, C→D, B→C, A→B | D→A, C→D, B→C, A none      | A            |
  | `ring4-cadb`               | C→D, A→B, D→A, B→C | C→D, A→B, D→A, B none      | B            |
  | `lead-in-abcd`             | A→B, B→C, C→D, D→C | A→B, B→C, C→D, D none      | D            |
  | `lead-in-dcab`             | D→C, C→D, A→B, B→C | D→C, C none, A→B, B→C      | C            |

- **Inputs.** Script-built, **not an office suite**: no editor lets a user make a cycle, because LibreOffice refuses one in its own model. Each `styles.xml` holds the four common styles in `office:styles`, each setting one attribute that no other style in the file sets, and an empty `office:master-styles`; `content.xml` uses each style once (a paragraph, a span or a frame). `meta:generator` is intact and says so: it names the script that built them and calls the file a synthetic input, hand-built. The script is not in this repository.

- **Outputs.** Written by LibreOffice Writer 26.8.3.1 (x86_64), Windows, headless, one process per file. `meta:generator` intact in all 15: `LibreOffice/26.8.3.1$Windows_X86_64 LibreOffice_project/861effc5289d539f15c4c18d1ba8579ffd78728b`. Command, per file:

  ```
  soffice.exe --headless --norestore --nologo --nodefault --nolockcheck -env:UserInstallation=<profile> --convert-to fodt --outdir <out> <input .odt>
  ```

  Kept as `.fodt`, as LibreOffice wrote them, and not made again as `.odt` (DS4-22).

- **Provenance:** inputs built and outputs written 2026-12-28 for the parent-style cycle unit. Copied byte-identical into this folder and renamed to the kebab-case convention on commit (`ring4-ABCD` → `ring4-abcd`, `leadin` → `lead-in`, and the outputs given the `-libreoffice` suffix); the SHA-256 of every copy was verified equal to its source after copying. Inspected by unzipping a copy and by reading the text: never opened in an editor.

- **Type:** regression. `tests/reader/registry-cycles.test.ts` reads every pair.

## Adding a fixture — quick checklist

1. Can a renderer-only model object test this? → tier 2, no file needed.

2. Otherwise, can a real `.odt` express it? → tier 1. Generate it minimally in a real editor, name it descriptively, add an index row with producer/version/contents/recipe.

3. Only if a real editor genuinely cannot author the case → tier 3 inline `content.xml`, with a comment explaining why a real file wouldn't do.

4. Keep it minimal. Keep it documented.
