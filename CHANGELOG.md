# Changelog

All notable changes to odf-kit will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **White space in paragraph content is now written so that ODF consumers keep it (#107).** `OdtDocument`, `OdsDocument` and the converters built on them wrote spaces, tabs and line feeds inside text runs as raw characters, and `content.xml` put pretty-printing line breaks between the inline children of a `<text:p>` or `<text:h>` with more than one child. Conforming consumers collapse such white space, so repeated spaces, tabs and line feeds became single spaces, leading indentation (for example in code blocks from `markdownToOdt` or `htmlToOdt`) was dropped, and `H<sub>2</sub>O` was read as `H 2 O`. Leading spaces, trailing spaces and runs of two or more spaces are now written as `<text:s>`/`<text:s text:c="n"/>`, tabs as `<text:tab/>` and line feeds as `<text:line-break/>`, including space runs split across neighbouring runs. `<text:p>`, `<text:h>`, `<text:span>` and `<text:a>` are serialized without line breaks between their children.

## [0.15.1] - 2026-12-29

### Security

- **A style that is its own parent, or a ring of styles that lead back to one another, no longer keeps `readOdt`, `odtToHtml`, `odtToMarkdown`, `odtToTypst` or `docxToOdt` from returning.** The ODT reader followed `style:parent-style-name`, and `docxToOdt` followed `w:basedOn` when it looked for a paragraph's heading level, without a record of the styles already visited. A crafted file of under 400 bytes, in which a style named itself or a second style that named it back, kept the call running until the process was killed. The work is synchronous, so a timer in the same process never fired and a `try`/`catch` around the call never got control. All six style families that the ODT reader resolves were affected (paragraph, text, table-cell, table-row, table-column and graphic), with default options. Both walks now keep that record.
  - In an `.odt`, the style of a cycle that is defined last in the document does not follow its parent: it resolves with its own properties over the family's default style. Every other style of the cycle keeps the parent it names, so a cycle of four styles keeps three of its links. A style that names itself resolves with no parent. ODF 1.4 does not say what a cycle means. Which link is dropped follows what LibreOffice Writer 26.8.3.1 does with the same files for paragraph, text and graphic styles, and the tests hold those files in pairs. The caller is not told that a cycle was found.
  - In a `.docx`, the heading-level walk stops at the first style it has already met, as the walk that collects a paragraph's properties has done since 0.10.0. No warning is added.

  Reported by F1Security Team HLML (@HLMLSAMDO), with a reproduction and a suggested fix. Affected: `readOdt` and `odtToHtml` from 0.6.0, `odtToTypst` from 0.8.0, `docxToOdt` from 0.10.0, and `odtToMarkdown` from 0.11.0.

- **A long chain of parent styles in an `.odt` no longer costs time that grows with the square of its length, and no longer runs out of memory.** With 0.15.0, a 102 KB `.odt` with 9,000 styles, each the parent of the next and each used by one paragraph, took about 42 seconds to read. A 125 KB file of the same shape, in which each style also set an attribute of its own, ended the process with heap out of memory under a 512 MB heap. Each resolved style held a copy of every property it inherits, and each style walked its whole chain again. A resolved style now looks a property up along its chain when it is asked, and remembers the answer. With 0.15.1 both files read in about 0.2 seconds, and the same shapes with 27,000 styles in about 0.5 seconds. No limit on chain length is added, and a document with no cycle resolves exactly as before. The report above also measured the slow chains; the out-of-memory case was found in our own review.

  Not covered by this fix: `docxToOdt` is still slow on a long `w:basedOn` chain with no cycle. A 93 KB `.docx` with 9,000 styles, each based on the next and each used by one paragraph, takes about 19 seconds to convert. That waits for a rework of how `docxToOdt` reads styles. A service that converts documents it does not trust should run the conversion under a limit of time and memory.

### Internal

- Tests of hostile input now run first in a child process on the built `dist/`, with a kill timer and a heap limit, so a regression fails the test and does not hang the run. `npm test` therefore needs a current `npm run build`; a hostile test says so at once when `dist/` is missing or older than `src/`.

## [0.15.0] - 2026-12-02

### Security

- **Document-controlled values can no longer add Typst code or markup to `odtToTypst` and `modelToTypst` output.** `odtToTypst` and `modelToTypst` (from `odf-kit/odt/to-typst` and `odf-kit/typst`) wrote values read from a document into the Typst source with the escaping for markup text only, or with none: a link target, a font family and the font and highlight colours inside Typst strings, a bookmark name as a label, an image's name, title and size inside a block comment, a section name inside a line comment, and the page size and margins and the table column widths as bare lengths in `#set page(…)` and `#table(…)`. A crafted `.odt` could therefore close the string, label, comment or call early and go on with Typst code and markup of its own, and Typst runs that code when the output is compiled. With the 0.14.6 emitter and Typst 0.15.1, such code ran from a link target, a font family, both colours, a bookmark name, an image name, a section name, the page width, a page margin and a column width. A crafted value could also hide content from the compiled document: a `/*` in an image name hid everything after the image, and a `//` in text hid the rest of its line. Each value is now written in a form that Typst reads back as exactly that value, or left out. A string escapes `\` and `"`. A bookmark name is written `<name>` when it is ASCII letters, digits, `_`, `-`, `.` and `:` and does not start with `.` or `:`, and `#label("…")` otherwise. Text escapes each character that Typst would read as markup at its place. A colour is written only as 3, 4, 6 or 8 hex digits, with or without a leading `#`, and a length only as an ODF length in `pt`, `mm`, `cm` or `in`, with `pc` and `px` converted exactly. An empty link target, an empty bookmark name, an image name, title or size holding `/*` or `*/`, and a section name holding a line break are left out. When a value is left out, a call whose only argument it was is not written and its content is, and the caller is not told. Not covered by this fix: the output of a document that is not trusted should be compiled under a limit of time and memory, because a document can be made whose output takes Typst very long, or very much memory, to compile. Reported independently by cazy8 and mgjxwmxhn. Affected from 0.8.0, when the Typst emitter was introduced.

### Added

- `ParagraphStyle` (from `odf-kit/odt/read`, `odf-kit/reader` and `odf-kit/odt-reader`) has two new optional fields, `lineHeightAtLeast` and `lineSpacing`. They hold the values of `style:line-height-at-least` (a minimum line height, ODF 1.4 Part 3 §20.317) and `style:line-spacing` (a fixed distance between lines, §20.318), verbatim. Before, the reader did not read either attribute. When the style that supplies the line-height setting also sets `fo:line-height`, only `lineHeight` is reported: `fo:line-height` has precedence in the same element, and `normal` disables the other two (§20.204). When that style sets both of the others without `fo:line-height`, both are reported, because the spec gives no precedence between them.
- `ParagraphOptions` (for `OdtDocument.addParagraph` and `addHeading`, from `odf-kit`, `odf-kit/odt`, `odf-kit/build-or-fill` and `odf-kit/build-or-fill/build-odt`) has two new options, `lineHeightAtLeast` and `lineSpacing` (#106, reported by lroder). They write `style:line-height-at-least` (a minimum line height, ODF 1.4 Part 3 §20.317) and `style:line-spacing` (a fixed distance between lines, §20.318). Each takes a length string with its unit, such as `"0.5cm"`. `lineSpacing` may be negative, as ODF 1.4 permits.

### Changed

- `odf-kit/odt/to-html` (`odtToHtml`, `renderOdtHtml`) writes the line-height setting in a new way (#106, reported by lroder). A `style:line-height-at-least` value becomes CSS `line-height` on the `<p>` or `<h1>`–`<h6>`, and the block's inline content is wrapped in one `<span style="line-height:normal">`. On a block, CSS `line-height` sets the minimal height of the line boxes; on the inline span, `normal` lets each line take the font's own height (CSS 2.1 §10.8.1). Before, at-least values were not written at all. An empty block gets no wrapper. `style:line-spacing` has no CSS form and is still not written. A negative `fo:line-height` or at-least value read from a file is no longer written, because CSS makes negative line heights illegal. Before, `fo:line-height="-50%"` became `line-height:-50%`. A value of 0 is not negative, so `-0%` is still written as given. Known differences, also stated on `ParagraphStyle.lineHeight`: an ODF percent is a minimum and an ODF length is fixed (ODF 1.4 Part 3 §20.204). In CSS a length on a block is a minimum, and a percent is computed from the block's own font size, which the renderer does not set.
- `ParagraphOptions.lineHeight` given as a number is now converted to a percent exactly, by moving the decimal point two places (#106, reported by lroder). Before, it was rounded to a whole percent: `1.555` gave `156%`, `1.005` gave `100%` and `1e-7` gave `0%`. They now give `155.5%`, `100.5%` and `0.00001%`. Whole percents such as `1.5` → `150%` are unchanged.
- The three line-height options now refuse values that ODF 1.4 does not permit, with a `TypeError` thrown by `addParagraph` or `addHeading` (#106, reported by lroder). Before, any value was written, which produced an invalid file. For `lineHeight` this means:
  - a number that is negative or not finite (`-0.5`, `NaN`, `Infinity`);
  - a string other than `"normal"`, a non-negative length or a percent (`"1.5em"`, `"-3pt"`, `"auto"`, `""`);
  - a negative percent such as `"-50%"`. ODF takes `fo:line-height` from XSL 1.0 §7.15.4, which makes negative values illegal. A percent of value 0 is not negative, so `"-0%"` is written as given, and the number `-0` gives `0%`.

  `lineHeightAtLeast` must be a non-negative length and `lineSpacing` a length. Each must be a string: a number, or a length with no unit, is refused. The throw is limited to these three options.

- A `px` length given to any of the three line-height options is written in `pt`, converted exactly by the same length core `htmlToOdt` uses for CSS px: `"12px"` → `"9pt"`. Before, `lineHeight: "12px"` was written as `12px`. odf-kit never writes `px` into ODF. A px value too long for the length core to convert is refused with a `TypeError`.
- `htmlToOdt` maps CSS `line-height` exactly (#106, reported by lroder). A unitless number becomes a percent by moving the decimal point, never through a JavaScript number: `1.555` → `155.5%`, and `1.00000000000000001` → `100.000000000000001%`, where the old path gave `100%`. An `em` value becomes a percent the same way, because an em is the element's font size (CSS 2.1 §10.8.1): `1.5em` → `150%`. Before, `em` values were dropped. A value of 0 is not negative, so `-0%` is now written as given instead of dropped. A leading `+`, the sign CSS allows on a number, is removed and the value converted: `+50%` → `50%`, `+1.5` → `150%`. Before, a `+` on a percent or a non-px length made `htmlToOdt` write a value ODF does not permit. Negative values, values too long to convert, and values with no ODF form (`rem`, `ex`, `calc()`, keywords other than `normal`) are dropped without notice. `normal` still writes nothing.
- `htmlToOdt` now writes a CSS `line-height` length or unitless number whose value is 0 but carries a minus sign as an unsigned zero, instead of dropping it (#106, reported by lroder): `-0pt` → `0pt`, `-0px` → `0pt`, and a unitless `-0` → `0%`. A `-0%` is still written as given. A value of 0 is not negative, and ODF 1.4 permits no minus sign on a non-negative length.
- `docxToOdt` converts `w:spacing` line spacing by its `w:lineRule` (#106, reported by lroder; #86). Before, every rule became a multiplier, `w:line`/240, so exact and at-least spacing came out as a percent of an assumed 12pt line.
  - `exact` becomes a fixed `fo:line-height` and `atLeast` becomes `style:line-height-at-least`, each in pt, converted exactly from twentieths of a point (`240` → `12pt`, `259` → `12.95pt`). A value with a unit keeps its digits and unit, and `pi` is written `pc`.
  - `auto` becomes an `fo:line-height` percent, the shortest decimal consistent with the 240ths of a line Word stores (`360` → `150%`, `259` → `108%`, where it was `107.91666666666666%`).
  - A `w:line` with no `w:lineRule` counts as `auto`.
  - A paragraph now inherits line spacing from its style when it sets none. Before, the paragraph's own empty setting replaced the style's.

  `auto` is not an exact match for an ODF percent. Word's `auto` counts in lines, and an ODF percent counts in font sizes (ODF 1.4 Part 3 §20.204). No exact mapping exists without font metrics. LibreOffice instead multiplies the font's natural line height: measured in LibreOffice 26.8, its 100% at 12pt Liberation Serif is 13.8pt. Some values have no ODF form: a unit under `auto`, a negative value, or an unknown rule. For these, nothing is written and `docxToOdt` adds a `warnings` entry. Before, they produced invalid or meaningless values.

- The Typst emitter behind `odtToTypst` and `modelToTypst` (from `odf-kit/odt/to-typst` and `odf-kit/typst`) is rebuilt, so that every value is written in a form that Typst reads back as that value (see Security). Its output changes in the ways listed here and under Fixed, and Typst output compared with 0.14.6 differs for many documents. The output is written for and tested with Typst 0.15.1. The documentation said "any Typst 0.11+ installation" before; no range of versions is claimed now.
- Typst output writes bold and italic in function form: `*bold*` is now `#strong[bold]`, and `_italic_` is `#emph[italic]`.
- Typst output escapes text where Typst would read a character as markup. `'` and `"` are now always escaped, because Typst reads an unescaped one as a smart quote: `it's "q"` is written `it\'s \"q\"`. Others are escaped only where they would start markup, among them: at the start of a line or of a call's brackets, `=` and, before white space, `-`, `+`, `/` and the `.` after a number; elsewhere, `-` before `-` or `?`, `/` before `/` or `*`, and the first `.` of `...`; and a `(`, `.` or `;` right after a call. So `- not a list` at the start of a line is written `\- not a list`, `a//b` is `a\//b`, and `#underline[u](x)` is `#underline[u]\(x)`. A U+FEFF that would be the first character of the output is written `\u{feff}`. An `=` is escaped only at the start of a line: `a\=b`, written for text that began with `=` after other text, is now `a=b`. What these escapes fix is under Fixed.
- Typst output keeps the spaces of the document's text. Two or more spaces in a row are written as a Typst string and print as written: `a  b` is now `a#"  "b`, where Typst printed one space. A single space that Typst would drop is written `#" "`: at the start or the end of a paragraph, a heading, a list item, a table cell or a footnote, beside a line break, before a footnote, and after another space across the edge of formatting. So a paragraph that is a space, `a` and a space is now `#" "a#" "`, and `a #text(…)[ b]` is `a #text(…)[#" "b]`. A tab, and each line-break character in text (line feed, carriage return, vertical tab, form feed, U+0085, U+2028, U+2029), is written as a space, so a carriage return and line feed become `#"  "`.
- Typst output for lists: an item whose child list is empty is no longer followed by a blank line, so `- a`, a blank line, `- b` is now `- a` and `- b` on the next line. A block that starts with a comment right after a list item, such as a paragraph that is an image placeholder, has `#[]` written before it: `/* [image: logo] */` is now `#[]/* [image: logo] */`. Without it, Typst reads the block as part of the list's last item, which matters once the placeholder is replaced with an image.
- Typst output for tables: the column count is taken from the widest row, counting merged cells and the columns held by cells that span rows from above, and column widths are written only when the first row has one cell for each column. A first row with a merged cell, written `columns: (4cm, 2cm)` before, now gives `columns: 3`. A row with fewer cells than the table has columns is filled with empty cells, `[]`. A merged cell that would reach past the last row, or over a column held from the row above, is cut to fit, and a column span above 1000 is written as 1000. What merged cells fix is under Fixed.
- Typst output for the page: `#set page(…)` is followed by a newline also when nothing follows it. A page margin given as a percentage is left out, so `#set page(margin: (top: 10%))` is no longer written.
- Typst output leaves out a length whose number has more than 30 digits before the decimal point, and a font size of 10^30 or more, of either sign. A page width of 31 digits, written as given before, is no longer written, and `#text(size: 1e+30pt)[x]` is now `x`. ODF sets no limit on the digits of a length; this bound is a deliberate departure from it. Digits after the decimal point are not limited.
- Typst output leaves out a value that cannot be written in its place, and a formatting call whose only argument it was, keeping the call's content (see Security). A font colour that is not hex digits, `#text(fill: rgb("red"))[hello]` before, which stopped the compile with "color string contains non-hexadecimal letters", now gives `hello`. A paragraph with an alignment the emitter does not know is written without one, where `#align(left)[…]` was written before.
- `modelToTypst` with a model built in code: a block node of unknown kind now throws `Error: modelToTypst: unknown BodyNode kind "<kind>"`, and in `"changes"` mode a tracked change of unknown `changeType` throws `Error: modelToTypst: unknown TrackedChangeNode changeType "<type>"`. Before, nothing was written for either. A heading deeper than 6 is written `#heading(depth: 7)[…]`, where `=======` was written before, and a heading deeper than 4294967295 is written as a paragraph, where `RangeError: Invalid string length` was thrown before. A font size given as the string `"1em"`, written `#text(size: 1empt)[x]` before, is left out and now gives `x`.
- The ODT-to-Typst guide and the module's documentation describe the new output. The guide has a new section, "Typst version and limits": the nesting depths at which Typst 0.15.1 stops, compiling the output of a document that is not trusted under a limit of time and memory, and a line to put before the output when a table cell or a list item that holds a long footnote runs over a page.

### Fixed

- `readOdt` treats `fo:line-height`, `style:line-height-at-least` and `style:line-spacing` as one setting for inheritance (#106, reported by lroder). The nearest style in the chain that sets any of them supplies the setting, and none of them is inherited past that style. Before, each attribute was inherited on its own. A paragraph style that set only an at-least or a line-spacing value therefore reported any `fo:line-height` it inherited. For example, a child of a `300%` style with `style:line-height-at-least="0.101cm"` reported `lineHeight: "300%"`, where LibreOffice lays its lines out at the font's natural height. The spec is silent on this: ODF 1.4 Part 3 §20.204 gives `fo:line-height` precedence only within one element. The rule follows LibreOffice's own rendering of three committed fixtures. Other paragraph properties are still inherited one by one. This also changes `odf-kit/odt/to-html` output: such a paragraph no longer gets its parent's `line-height` in CSS. The HTML form of the two new fields is under Changed.

- `odtToTypst` and `modelToTypst`: the page-number and page-count fields now compile with Typst 0.15.1. `#counter(page).display()` is written `#context counter(page).display()`, and `#counter(page).final().first()` likewise. Before, Typst stopped with "can only be used when context is known".
- A justified paragraph is written `#par(justify: true)[…]`. Before, `#align(justify)[…]` stopped the compile with "unknown variable: justify".
- A line break is written as `\` and a space. Before, it was `\` and a newline, and in a heading or a list item the text after it left the heading or the item: `= before\`, a newline, `after` is now `= before\ after`.
- A line-break character inside a span of text no longer ends a heading or a list item: it is written as a space, so a heading `a`, line feed, `b` is now `= a b`. Before, the text after it left the heading.
- A bookmark inside a heading no longer ends it: `= Intro<intro> more`, where ` more` left the heading, is now `#heading(depth: 1)[Intro<intro> more]`. A heading whose bookmark is written `#label("…")` keeps the `=` form.
- Two lists of the same kind, one right after the other, stay two lists: the second is written `#list(…)` or `#enum(…)`. Before, Typst joined them into one, and a numbered list went on counting: `+ a`, a blank line, `+ b` is now `+ a`, a blank line, `#enum([b])`.
- A nested list that is the first thing in a footnote, or in a tracked change in `"changes"` mode, now nests: a newline is written after the opening `[`. Before, `#footnote[- x`, a newline, `  - y]` gave two items side by side.
- Text that Typst read as markup is kept as text. Before, at the start of a line, `- ` made a list item, `+ ` and `1. ` made numbered-list items, and `/ ` stopped the compile with "expected colon"; `//` hid the rest of its line; and `#underline[u](x)` stopped the compile with "expected function, found content". Each is now escaped, as listed under Changed.
- A bookmark whose name is not ASCII letters, digits, `_`, `-`, `.` and `:` now compiles: `Text<Einführung 1>`, which stopped the compile with "unclosed label", is now `Text#label("Einführung 1")`.
- Merged table cells are written with `table.cell(colspan: …, rowspan: …)`. Before, a span was not written, so every cell after a merged cell moved. A first row with no cells no longer gives `columns: 0`, which stopped the compile with "number must be positive", and a short row is filled with empty cells so that the cells after it keep their places: `[a], [b], [c], [d], [e]` in two columns is now `[a], [b], [c], [], [d], [e]`.
- A table cell's lists, tables, headings and paragraphs are written. Before, only the cell's inline text was written, so a list or a table in a cell was lost.
- A page size, a margin or a column width in `px` or `pc`, or with a `.` before its unit, now compiles: `12px` is written `0.3175cm`, `6pc` is `2.54cm`, and `21.cm` is `21cm`. Before, Typst stopped with "invalid number suffix" or "cannot access fields on type integer". A `px` or `pc` value written with more than 64 characters is left out.
- An image name holding `*/` no longer stops the compile: the placeholder falls back to the image's title, or to `image`. Before, `/* [image: a*/b] */` stopped the compile with "unexpected end of block comment".
- A U+FEFF at the very start of the output is kept. Typst drops a byte-order mark at the start of a file it loads, so the character was lost; it is now written `\u{feff}`.

## [0.14.6] - 2026-11-15

### Security

- **Document-controlled style values can no longer add CSS declarations in `odtToHtml` and `odsToHtml` output.** `odtToHtml`, `renderOdtHtml`, `toHtml()`, `odsToHtml` and `renderOdsHtml` wrote each style value read from a document into a `style` attribute with HTML escaping only, which does not cover the `;` that separates CSS declarations. A crafted `.odt` or `.ods` could therefore end a value such as a color, a font name or a width early and add declarations of its own to that element, such as `position: fixed`, or a `background` image loaded from another server. A value could also remove the renderer's own later declarations, or mark itself `!important`. Each value is now checked before it is written, and one that would not stay exactly one declaration at normal priority is left out: a value holding a top-level `;`, `{` or `}`, an unclosed string, function, bracket or comment, a malformed string or `url()`, a trailing backslash, or a trailing `!important`. The rest of the `style` attribute is written as before, and the caller is not told when a value is left out. A value that stays one declaration is written unchanged, so the check says nothing about what a value means or what it makes a browser fetch: HTML converted from an untrusted document should still be sanitized or shown in a sandboxed context. Affected from 0.6.0 (`odtToHtml`) and 0.9.8 (`odsToHtml`), when each first wrote `style` attributes.

### Changed

- Generated files now declare ODF 1.4 instead of 1.2 (office:version and manifest:version). Validators choose a schema from the declared version: OASIS odfvalidator 0.13.0 validates these files against ODF 1.4, while 0.12.0 and 1.0.0-BETA1 fall back to the ODF 1.1 schemas for a 1.4-declared file and report an error on manifest:version. fillTemplate keeps the template's own declared version.
- The README, the documentation site and code comments now state OASIS OpenDocument (ODF) 1.4 instead of ODF 1.2 or ODF 1.2+.

### Fixed

- `xlsxToOds` no longer writes an empty `table:table-row`, which is invalid ODF. A row with no cells, such as a gap between data rows, now holds one empty cell repeated across the sheet's columns. A row that holds only an empty merged range now holds an empty cell spanning the range, plus its covered cells.
- `xlsxToOds` keeps a merged range whose top-left cell is empty. Before, the merge was dropped without notice.
- `xlsxToOds` no longer moves cells next to or below a merged range. Covered positions were written twice, which pushed later values to the right and added extra columns to the sheet.
- `OdsDocument`: `addRow([])` now writes a valid row (one empty cell, repeated across the sheet's columns) instead of an empty `table:table-row`. A cell object with `value: null` and a `colSpan` or `rowSpan` above 1 is now written as an empty spanning cell. Before, it kept its span but was given a value from its `type`: an empty string (`"string"`), `false` (`"boolean"`), `0` (`"percentage"`), the formula `of:null` (`"formula"`), or the invalid `office:value="null"` (`"float"`, `"currency"`); `"date"` threw a TypeError.

## [0.14.5] - 2026-10-20

### Security

- **Document-controlled values reaching Markdown output unescaped are fixed in `modelToMarkdown` and `odtToMarkdown`.** Link destinations, image names and alt text, field values and document text were written into the Markdown without escaping. A crafted `.odt` could therefore end a link early and start another, put a `javascript:` or `data:` URL into a link or image, or carry raw HTML such as `<script>` or an `onmouseover` attribute, which renderers that pass HTML through (including `marked` at its defaults) emit as live markup. Link and image destinations are now escaped per CommonMark, and they are classified by URL scheme after character references are decoded. `http`, `https`, `mailto`, `tel`, relative and protocol-relative (`//`) destinations are emitted. Any other scheme, `javascript:`, `vbscript:`, `file:` and `data:` among them (apart from the `embedImages` image types in the next bullet), is emitted as visible literal text such as ``\[text\]\(`javascript:…`\)``: the link text and the refused scheme are shown, the rest of the destination is omitted, and nothing is live. Leading and trailing spaces and control characters, and embedded tabs and line breaks, are now removed from destinations, as a browser's URL parser removes them. Text, alt text and field values now also escape `<` and `&`. GFM table cells no longer double the escaping backslashes. Credit: Pethu Kannan G, for the scheme finding and downstream-impact testing. Affected from 0.11.0, when the Markdown emitter was introduced.
- **`embedImages` now embeds only six image types.** With `embedImages: true`, an image is embedded as a `data:` URL only when its media type is `image/png`, `image/gif`, `image/jpeg`, `image/webp`, `image/bmp` or `image/tiff`. The match is ASCII-case-insensitive on type and subtype, and anything after the first `;` is ignored. **Every other media type is emitted as the visible blocked form** ``!\[alt\]\(`data:…`\)`` instead of an image. That includes `image/svg+xml`, `image/wmf`, `image/emf`, other registered image types such as `image/avif` or `image/heic`, unregistered spellings such as `image/x-ms-bmp`, and a type written with a space before its `;`. Nothing throws. A `data:` URL as a link (not image) destination is always blocked.

### Changed

- **The ODT emitters now reject an inline node of unknown kind with a clear error.** `renderOdtHtml`, `modelToMarkdown` and `modelToTypst` (and `odtToHtml`, `odtToMarkdown`, `odtToTypst` and `toHtml()`, which use them) previously sent any unrecognised inline node to the text renderer: one without a `text` field threw an unrelated `TypeError`, and one with a `text` field was emitted as plain text. They now throw `Error: … unknown InlineNode kind "<kind>"`. Output for every model that matches the `InlineNode` type is unchanged; only hand-built models outside the type are affected. Internally, each dispatcher is now checked by the compiler for exhaustiveness, so a future inline node kind cannot ship unhandled.

## [0.14.4] - 2026-10-05

### Changed

- **A `draw:frame`'s content is now chosen by the document author's order, not by a fixed preference for `draw:image`.** ODF 1.3 Part 3 §10.4.1: _"The order of content elements reflects the document author's preference for rendering, with the first child element being preferred. That means that consumers should render the first child element that they support."_ The reader now walks the frame's children in document order and renders the first one it supports — `draw:image` as an image, `draw:text-box` degraded to its text — skipping any representation it cannot render. Previously it took a `draw:image` wherever it sat in the frame and fell back to `draw:text-box` only when there was none. **This is a conformance change, not a bug users are hitting.** The old behaviour is permitted by the same section — a consumer _may_ choose the representation it supports best — so what changes is that the reader now does the thing the spec prefers rather than a thing the spec tolerates.
- **No LibreOffice document's output moves.** LibreOffice writes more than one rendition into a frame in two shapes, and both are unaffected: an embedded chart, formula or spreadsheet becomes `draw:object` followed by its replacement `draw:image`, where the object is a representation odf-kit does not support, so the replacement image is selected before and after; and an SVG or metafile becomes the original `draw:image` followed by a raster fallback `draw:image`, where the first is already the one the reader took. LibreOffice never writes a `draw:text-box` beside a `draw:image` — it puts the preferred rendition first deliberately, and says so in its ODF export filter. The change therefore bites only on a frame whose first supported child is a text box standing before an image: legal under the grammar, permitted by §10.4.1, written by no producer we have evidence of, and previously read as the image with the text silently dropped. If you generate ODF programmatically and order renditions yourself, this is the case that now behaves as §10.4.1 says it should.
- **The code comment that justified the old rule was wrong, and is replaced.** `src/odt/read/parser.ts` stated that the grammar does not rank the eight representations _and that Part 3 carries no prose that does_. The first half is true; the second is false. §10.4.1 and §10.4.2 are descriptive prose about `<draw:frame>` in Part 3 — the file has been in `spec/` since 2026-08-04 — and §10.4.1 is exactly the ranking the comment said did not exist. The preference was labelled as odf-kit's own decision when the spec had already settled it. The comments now cite the section and quote the sentence.
- **What is unchanged, and still owed.** Six of the eight representations — `draw:object`, `draw:object-ole`, `draw:applet`, `draw:floating-frame`, `draw:plugin` and `table:table` — are still unread; a frame holding only those still yields nothing, silently. That is now a skip rather than a fixed preference, which makes it a smaller surprise but not a smaller gap. §10.4.1 also carries a `shall`: a frame _"shall contain at least one content element."_ odf-kit neither enforces nor discloses it — an empty frame is accepted and yields nothing. Both limits have tests pinning them so a later fix is a visible change rather than a silent one.

## [0.14.3] - 2026-09-19

### Fixed

- **Text inside a `draw:frame` is no longer dropped** (#94, reported by juongithub). A frame holding no `draw:image` was discarded whole, and silently: the paragraph containing it read as empty, with nothing in the model or the output to say content had been lost. A frame with no image now degrades to the text of its `draw:text-box`. **The producer this affects is LibreOffice Writer's own native save** — Insert → Text Box, then save as `.odt`, which writes `text:p > draw:frame > draw:text-box > text:p`. If your LibreOffice text boxes have been disappearing from `readOdt` output or rendering as empty paragraphs, this is that defect. **The `.docx` round-trip path was never affected**: a text box saved as `.docx` and converted back by LibreOffice returns as `draw:custom-shape`, whose text has always been read. The issue attributes the problem to that conversion path; the defect is real but the mechanism is the native save, and both documents are now committed as fixtures so the difference is on the record.
- **This changes output from four published pathways, not only the reader.** The fix is in the shared ODT parser, so `odf-kit/odt/read`, `odf-kit/odt/to-html`, `odf-kit/odt/to-markdown` and `odf-kit/odt/to-typst` all emit text they previously omitted — as do the legacy aliases that re-export them. Documents containing framed text boxes will produce more content than they did in 0.14.2. That is the point of the fix, but it is a behavioural output change in four places, and anyone diffing converted output across releases should know why it moved.
- **The limits, stated rather than left to be discovered.** The frame's own structure is not modelled — that a frame was there at all, its name, and its dimensions are still absent from the model. Paragraphs inside a text box concatenate with no separator, because the reader's inline model has nowhere to mark a block boundary, so a two-paragraph text box reads as `First paraSecond para` — and because the boundary is lost in the model, it is lost downstream too: `odtToHtml`, `odtToMarkdown` and `odtToTypst` each emit that as one unbroken run, not two paragraphs. Text-box paragraphs also render in the surrounding paragraph's formatting: their own styles are not resolved. Present and imperfect is a deliberate choice over absent, and each limit has a test pinning it so a later improvement is a visible change rather than a silent one.
- **Six of the eight representations a `draw:frame` may hold are still dropped silently, and which one you lose depends on what else the frame contains.** `draw:object`, `draw:object-ole`, `draw:applet`, `draw:floating-frame`, `draw:plugin` and `table:table` yield nothing on their own — a table inside a frame still vanishes whole — while the same content sitting beside an image or a text box leaves you with the image or the text instead. This is recorded, not fixed: #94 covers the text case only.

### Changed

- **Public documentation corrected where it contradicted the code.** The npm package description covered `.odt` only, omitting `.ods` and every inbound converter. The README and `publiccode.yml` gave three different counts of the library's capability modes; the count is derived from the exports map and is fifteen. `publiccode.yml` understated the runtime dependencies, naming only `fflate`; odf-kit has two, `fflate` and `marked`. `publiccode.yml` listed ODT-to-PDF conversion as a feature — odf-kit emits Typst markup and a Typst compiler produces the PDF. `CONTRIBUTING.md` told contributors the pre-commit pipeline enforces OASIS validation; CI runs the validator on push, over the `OdtDocument` builder surface, and the local gate does not run it at all. No code changed; the claims did.

## [0.14.2] - 2026-09-13

### Security

- **Document-controlled values reaching HTML attributes unescaped are fixed in both to-HTML renderers** (GHSA-3cgg-c5pp-57h6). `odtToHtml` and `odsToHtml` assembled inline CSS by string interpolation and wrote it into `style="…"` without escaping, so a value carrying a double quote terminated the attribute early. Text content and the `href`, `src`, `alt`, `id` and `data-*` attributes were already escaped; the style strings were the gap, and they carry values taken verbatim from document styles — `fo:color`, `fo:background-color`, `fo:font-family`, the margin, padding, border and line-height properties, `style:vertical-align`, and the column-width and row-height geometry. A crafted `.odt` or `.ods` could therefore inject markup into the rendered output, which both functions exist to produce for embedding. Reported by Pethu Kannan G, with reproductions and a suggested fix. These two renderers reached their current form in 0.14.0, so the style-attribute sites are affected from that release onward; the image path below is older.
- **Every hand-built attribute in both renderers now escapes its interpolated values.** The escaper is the one the writer side has always used for XML attributes, exported internally rather than newly written — eleven interpolation sites across the two files, covering thirteen document-controlled values. The image `src` data URI is included, and it is the older half of this: its media type and payload have been interpolated unescaped since 0.10.0, four minor lines before the style-attribute sites existed. It is a different class from the style strings — a data URI rather than inline CSS — but the same defect, and it was found by auditing the surrounding code rather than by the report. Both values are now escaped unconditionally rather than on an argument about which characters base64 can contain.
- **Accepted input is unchanged and no conversion that previously succeeded now fails.** Output differs only where a value contained a character that requires escaping — where it does, the value is preserved as an entity rather than breaking its attribute. A regression test covers each site, and the reporter's three reproductions are committed as end-to-end confirmation.
- **The ODT renderer's file header no longer claims the output is "safe to embed in any context."** That sentence was wrong in two ways: it listed `src` among the escaped attributes when the image path escaped neither of its interpolated values, and its conclusion did not follow from its premise even for the attributes it named correctly. Escaping prevents markup breakout; it says nothing about where a URL points, what a CSS value causes a browser to fetch, or what a consumer's page permits. The replacement states the mechanism and its limits, and asks consumers embedding the output to sanitize it or render it in a sandboxed context. **This is a correction to a false assurance, not a change in behaviour** — anyone who relied on that sentence should read the new one.

### Changed

- Markdown parsing corrections from `marked` 18.0.9 (bumped from 18.0.7, PR #83).
  Two default-path fixes change emitted output: an unmatched strong run before
  emphasis now stays literal (`**foo *bar*` keeps the asterisks rather than
  applying bold), and blockquote continuation after a blank line no longer
  inherits spurious deeper nesting. Both move `markdownToOdt` output toward CommonMark; documents converted with these constructs will differ from 0.14.1 output.

## [0.14.1] - 2026-08-11

### Security

- **Polynomial regular-expression backtracking in the length core is fixed** (CodeQL `js/polynomial-redos`, alerts #28 and #29 — High). The expressions matching ODF length and percentage lexicals shared the numeric core `\d+\.?\d*`: because the dot was optional, `\d+` and `\d*` were both applicable to the same run of digits, so an _n_-digit input produced on the order of *n*²/2 backtracking paths before the anchored suffix failed. Both are reachable from raw document attribute text, which makes a crafted `.odt` the direct threat model. The rewrites are language-equivalent — `\d+(?:\.\d*)?` accepts exactly the same lexicals as `\d+\.?\d*`, including the trailing-dot form — and are proven so by a differential test that compares the old and new expressions for identical accept/reject decisions and identical capture groups, and separately compares the whole pre-change parsing pipeline against the shipped one. Accepted input is unchanged.
- **The same class in decimal formatting is fixed** (alert #30 — moderate). The trailing-zero strip used an expression unanchored at the left, quadratic on long runs of zeros; it is now a character walk. CodeQL traced this one from caller-supplied API arguments rather than from document text, hence the lower severity. Worth recording: the strip's three states are provably unreachable from every public entry point — the rational core normalises to lowest terms, so no computed numerator ends in zero, and the shortest-decimal search returns at the minimal scale, where a trailing zero would contradict minimality. The rewrite removes the cost regardless, and the release adds a sweep asserting the guarantee that makes the strip unreachable: no decimal odf-kit computes ever carries a trailing zero in its fractional part or ends in a bare dot. Values you hand in are unaffected — a lexical such as `1.500cm` is still preserved verbatim.
- **Two further sites of the same class are fixed in CSS dimension parsing** (`htmlToOdt`'s px and unitless line-height handling). These were found by a manual idiom sweep of the source rather than by CodeQL, which did not flag them, and they sit on the same untrusted-input path as the alerts above. Language-equivalent rewrites; accepted input unchanged.
- **New documented input bound: numeric lexicals longer than 64 characters are rejected.** `parseOdfValue` returns `undefined`; value-constructing APIs throw an error naming the bound, and that error excerpts the offending text rather than echoing unbounded input back. This is a deliberate deviation from the ODF RNG grammar, whose `[0-9]*` is unbounded. The bound is derived rather than chosen — from odf-kit's own precision ceilings, the 25-fractional-digit emission search and the 15-significant-digit float boundary — and sits far beyond any observed producer output, where the deepest values seen carry about six digits. It exists to bound parse cost against crafted documents, and it also closes a non-regex cost path in which very long inputs drove BigInt and GCD work with no expression involved.
- **CSS px values with 25 or more fractional digits now degrade instead of converting.** This is a narrowing of accepted input, not only a crash fix. Such a value implies an interval narrower than the emission search's finest grid, so before this release roughly a quarter of them threw and the rest converted, decided by the mantissa's digits — behaviour no caller could predict. The threshold is the guaranteed-safe one, derived from the search ceiling and the px-to-pt factor rather than measured, so conversion either succeeds or is declined deterministically. Values at 24 fractional digits and below convert exactly as before; no producer emits at this depth.
- **`htmlToOdt` no longer throws on CSS lengths it cannot convert.** Its documented contract — unconvertible input yields "property not extracted", never an exception — was violated by two lexical classes reachable from crafted CSS: the trailing-dot form (`12.px`), which the expression accepted but the length core rejected, and values past the emission ceiling. All three rejection classes — malformed shape, over the 64-character bound, and past the emission depth — now degrade, so the property is simply absent from the output and conversion completes. The bound throws at API boundaries, where a programmer can act on the error, and degrades at document boundaries, where attacker-controlled input must not abort a conversion.

## [0.14.0] - 2026-08-10

**Strictly-additive package restructure: 19 new canonical sub-export
paths, a generated API reference, and permanent legacy aliases.**

Every conversion pathway now lives at a path named for the format it
consumes (`odf-kit/html/to-odt`, `odf-kit/odt/to-markdown`,
`odf-kit/xlsx/to-ods`, …). The exports map grows from 13 to 32 paths.

- **Nothing breaks.** Every pre-0.14 import path is preserved forever as
  a legacy alias (`odf-kit/reader`, `odf-kit/template`, …) — verified
  mechanically: every symbol published by 0.13.14 resolves identically
  from its original path, enforced by a dedicated test suite and a
  type-level gate check.
- New paths: `odf-kit/length` (exact-rational ODF length utilities),
  `odf-kit/types` (adapter contract types — resolves the `odf-kit/types`
  import documented in the 0.13.2 changelog), and an
  `odf-kit/build-or-fill` convenience umbrella.
- `odf-kit/markdown` additively gains `markdownToOdt` alongside the
  emitter functions.
- New generated API reference at `docs/reference/` (TypeDoc); the API
  page became the guide at `docs/guides/`, with corrected value sets for
  `align` (6 values), image `anchor` (3 values), and `BodyNode.kind`
  (all 6 kinds).
- New `ARCHITECTURE.md` documenting the tree, the alias policy, and the
  compatibility guarantee.

## [0.13.14] - 2026-08-07

### Fixed

- **Paragraph direction is now modelled in both conversion directions** — odf-kit did not represent `style:writing-mode` anywhere: `htmlToOdt()` discarded the `dir` attribute, and `odtToHtml()` never read the ODF attribute back. Because a right-to-left paragraph is right-aligned by default, editors write no explicit alignment for it at all — so a document whose alignment was carried by its direction arrived left-aligned, with no alignment value having been lost. `htmlToOdt()` now maps the `dir` attribute and the CSS `direction` property onto `style:writing-mode` (inline CSS takes precedence, matching browser resolution; `dir="auto"` has no ODF equivalent and is not emitted), and `odtToHtml()` renders right-to-left modes as a `dir` attribute on the paragraph or heading. Vertical writing modes are carried in the reader's model but not rendered. Direction and alignment are handled independently, so a right-to-left paragraph with explicit left alignment round-trips correctly. `ParagraphOptions` gains `writingMode`, and its `align` option now also accepts the direction-relative `start` and `end` values that the ODF grammar permits and that Word writes on export. Verified against a real Qt-authored Arabic document: 14 right-to-left paragraphs survive HTML → ODT → HTML intact, with the generated file passing the OASIS validator. Fixes [#81](https://github.com/GitHubNewbie0/odf-kit/issues/81) and [#82](https://github.com/GitHubNewbie0/odf-kit/issues/82) — the same missing concept at opposite ends of the pipeline. Thanks to [@abdulrahman-103](https://github.com/abdulrahman-103) for both reports and the documents used to verify.

### Added

- **Reader fixture corpus** — `tests/reader/fixtures/` gains its first committed documents, `alignment-ltr.odt` and `alignment-rtl.odt`, authored in LibreOffice Writer with full provenance and regeneration recipes.

## [0.13.13] - 2026-08-07

### Added

- **Custom page dimensions in the HTML, Markdown, Lexical, and TipTap converters** — `pageWidth` and `pageHeight` options accept any ODF length (`"215.9mm"`, `"8.5in"`, `"21cm"`) and override the `pageFormat` preset. Values are written to the document exactly as given, including mixed units across dimensions and margins — a page can be sized in millimetres with inch margins and every value survives verbatim. Completes the page-size half of [#76](https://github.com/GitHubNewbie0/odf-kit/issues/76); custom margins were already supported. Thanks to [@abdulrahman-103](https://github.com/abdulrahman-103) for the request.

### Fixed

- **Orientation detection and the landscape swap are now unit-aware** — both the reader (deriving portrait/landscape from page dimensions) and the writer (swapping dimensions into landscape order when `orientation: "landscape"` is set) previously compared bare numbers with the units stripped, so a page 11 inches wide by 21 centimetres high compared as 11 < 21 and was reported portrait despite being physically landscape. Both sites now compare through the exact-rational length core, so mixed-unit dimensions resolve correctly; dimensions that cannot be parsed yield no derived orientation rather than one computed from garbage. Documents whose dimensions share a unit — every document produced by the converters' presets — were unaffected.

## [0.13.12] - 2026-08-06

### Added

- **Paragraph spacing and line height in `htmlToOdt()`** — the HTML parser now extracts `margin-top`, `margin-bottom`, and `line-height` from inline styles and carries them into the generated ODT as `fo:margin-top`, `fo:margin-bottom`, and `fo:line-height`. All CSS line-height forms are handled: unitless multipliers (`1.5` → `150%`), percentages, and lengths; `normal` maps to the ODF default. Pixel values are converted through the new exact-rational length core rather than floating-point arithmetic — the conversion treats the source's precision as its tolerance and emits the shortest decimal within it, so Qt's `line-height:21.6533px` (a rounding artifact of 16.24pt) is recovered as exactly `fo:line-height="16.24pt"`, and `margin-top:12px` becomes `9pt`. Pixel units are never emitted. Percentage margins are deliberately not extracted: CSS resolves vertical margin percentages against container width while ODF resolves them against the parent style's margin, so the same value means different things in the two systems and passing it through would be silently wrong. Negative values for these properties are dropped as the ODF grammar requires non-negative lengths there. The reading direction already existed: `odtToHtml()` returns these properties as inline CSS, so they now round-trip. Addresses the paragraph-spacing and line-spacing half of [#76](https://github.com/GitHubNewbie0/odf-kit/issues/76); page size and page margins remain in progress. Thanks to [@abdulrahman-103](https://github.com/abdulrahman-103) for the request and the real-world documents used to verify.
- **Exact-rational length core (`src/core/length.ts`)** — internal foundation for unit handling: BigInt-rational arithmetic with no floating point, byte-exact preservation of values read from documents, interval-based shortest-decimal conversion for quantized sources (px, twips, EMU), and exact cross-unit comparison. Not yet exposed as public API.

## [0.13.11] - 2026-08-05

### Fixed

- **Paragraph alignment dropped when expressed as an `align` attribute** — when converting HTML, `htmlToOdt()` silently discarded alignment on any element that used the presentational `align` attribute (`<p align="right">`) rather than inline CSS (`<p style="text-align: right">`). Qt's `QTextDocument` and other editors emitting HTML 4 style markup use the attribute form, so entire documents converted with every paragraph flattened to the default alignment. The parser read alignment only from the inline `style` attribute; it now falls back to the `align` attribute when no inline `text-align` is present, with inline CSS taking precedence where both appear, matching browser resolution order. Attribute and CSS values are now compared case-insensitively. Separately, headings never received paragraph options at all, so alignment on `<h1>`–`<h6>` was dropped regardless of how it was expressed; headings now carry alignment through the same path as paragraphs. Verified against a real Qt-authored document, with the generated file passing the OASIS ODF validator without errors or warnings. Fixes [#81](https://github.com/GitHubNewbie0/odf-kit/issues/81) and, as a consequence of the same defect, [#82](https://github.com/GitHubNewbie0/odf-kit/issues/82) — the ODT reported there was odf-kit output that had already lost its alignment on the way in, so `odtToHtml()` was reading a document with no alignment to find. Thanks to [@abdulrahman-103](https://github.com/abdulrahman-103) for both reports and the reproduction files.

## [0.13.10] - 2026-07-07

### Fixed

- **Table row loops authored inside table cells now repeat the whole row** — when a template's loop markers were typed the natural way, with `{#tag}` in one cell and `{/tag}` in another cell of a table row, the engine repeated the raw text between the markers instead of the row, corrupting the table (a spurious extra cell, merged values). This was the only authorable placement in LibreOffice, since table text always lives inside a cell's paragraph — the previously-working placement (bare markers flanking a whole `<table:table-row>`) cannot be typed in Writer. The replacer now detects when a section's markers straddle table structure and repeats the enclosing `<table:table-row>` instead, stripping the markers; loops whose markers span several rows repeat the whole row span. Nested tables inside a loop row are handled via depth-counted row matching. Previously-supported placements (inline, whole-paragraph, and markers flanking a whole row) render exactly as before. Resolves the odf-kit side of [nextcloud/formvox#112](https://github.com/nextcloud/formvox/issues/112) (follow-up from [nextcloud/formvox#111](https://github.com/nextcloud/formvox/issues/111)). Thanks to [@Sam428-png](https://github.com/Sam428-png) for the diagnosis and upstream report.

## [0.13.9] - 2026-06-29

### Fixed

- **Table heading rows dropped on read** — when reading ODT, `readOdt()` and `odtToHtml()` silently discarded table heading rows (the rows marked by LibreOffice Writer's "Repeat heading rows after page break", stored in ODF as `<table:table-header-rows>`). The same table converted correctly when the heading row was left unmarked, but vanished entirely once it was marked. The reader's table parser only iterated `<table:table-row>` elements that were direct children of `<table:table>`, so rows nested inside the `<table:table-header-rows>` wrapper were never visited and were dropped. The parser now collects rows recursively, descending through `table:table-header-rows`, `table:table-row-group`, and `table:table-rows`, and column definitions through `table:table-columns`, `table:table-column-group`, and `table:table-header-columns`. Heading rows are flagged and rendered into `<thead>` with `<th scope="col">` cells; tables with no heading rows render exactly as before. Covered by parser and renderer regression tests. Fixes [#51](https://github.com/GitHubNewbie0/odf-kit/issues/51). Thanks to [@wheymann](https://github.com/wheymann) for the report.

### Added

- **`isHeader` field on `TableRowNode`** — the reader's table row model gains `isHeader: boolean`, true for rows originating from a `<table:table-header-rows>` wrapper, mirroring `DocxTableRow.isHeader` in the DOCX reader. Additive for consumers reading the model — no breaking changes.

## [0.13.8] - 2026-06-17

### Fixed

- **Block content inside table cells dropped on read** — when reading ODT, `readOdt()` and `odtToHtml()` silently discarded any block-level content inside a `<table:table-cell>` other than paragraphs. Lists, headings, nested tables, and the boundaries between multiple paragraphs in a cell did not appear in the output. The reader modeled a cell as flattened inline content only, so block children had no representation and were dropped during the parser's cell walk. Cells now carry full block content and are parsed and rendered through the same path used for the document body, so a list (or heading, or nested table) inside a cell converts the same as it would anywhere else. Covered by a regression test against a real LibreOffice document with list, heading, multi-paragraph, and nested-table cells. Fixes [#45](https://github.com/GitHubNewbie0/odf-kit/issues/45). Thanks to [@wheymann](https://github.com/wheymann) for the report.

### Added

- **`body` field on `TableCellNode`** — the reader's table cell model gains `body?: BodyNode[]`, the faithful block-level representation of cell content (paragraphs, headings, lists, nested tables). The existing `spans` field is retained for backward compatibility and derived from `body` (paragraph and heading text; lists and tables have no inline projection). Additive — no breaking changes.

## [0.13.7] - 2026-06-09

### Added

- **`currency:CODE:right` and `currency:CODE:N:right` number formats** — `OdsCellOptions.numberFormat` now accepts an optional `:right` position parameter to place the currency symbol after the value with a non-breaking space (e.g. `1 234,56 €`), matching European typographic convention used in France, Germany, Spain, Italy, Portugal, the Netherlands, and most other Eurozone countries. The reader's reverse-mapping in `readOds()` follows suit: documents with right-positioned currency cells return `numberFormat: "currency:CODE:N:right"`. Default behaviour (`currency:EUR`, `currency:EUR:2`) is unchanged — symbol remains on the left for backward compatibility. Fixes [#44](https://github.com/GitHubNewbie0/odf-kit/issues/44). Thanks to [@pascal-brand38](https://github.com/pascal-brand38) for the report.

## [0.13.6] - 2026-06-08

### Fixed

- **XLSX→ODS formula cell interface mismatch** — `xlsxToOds()` now correctly round-trips formula cells. Previously, the cached numeric result ended up in `table:formula` (e.g. `of:3`) and `office:value` was hardcoded to `0`, producing spec-invalid XML that LibreOffice masked by evaluating the cached result as a constant. The converter now maps the cached result to the correct ODS value type (`float`, `string`, `boolean`, or `date`) and passes the formula expression separately, so `table:formula` holds the expression (e.g. `of:=SUM(1,2)`) and `office:value` holds the cached result (e.g. `3`). Fixes [#25](https://github.com/GitHubNewbie0/odf-kit/issues/25).
- **`formula` field added to `OdsCellObject` and `OdsCellData`** — formula cells can now be constructed directly: `{ value: 3, type: "float", formula: "=SUM(A1:A2)" }`. The existing `{ value: "=SUM(A1:A2)", type: "formula" }` shorthand is preserved for backward compatibility.

### Internal

- Dependency updates: `typescript-eslint` 8.60.0→8.60.1, `vnu-jar` 26.5.22→26.5.29, `eslint` 10.4.0→10.4.1. CI action bumps: `actions/configure-pages` 5→6, `actions/upload-pages-artifact` 3→5, `actions/deploy-pages` 4→5. `homepage`, `bugs`, and `engines` fields added to `package.json`. New GitLab release workflow.

## [0.13.5] - 2026-06-04

### Fixed

- **Landscape orientation produced portrait dimensions** — `htmlToOdt()`, `markdownToOdt()`, `lexicalToOdt()`, and `tiptapToOdt()` previously resolved a portrait preset and passed portrait width/height to `setPageLayout` alongside `orientation: 'landscape'`. The result: `styles.xml` emitted `style:print-orientation='landscape'` but kept `fo:page-width`/`fo:page-height` in portrait order, and LibreOffice and Word opened the resulting documents in portrait. `buildStylesConfig()` now swaps resolved dimensions when `isLandscape && width<height`, completing the existing swap-when-absent logic. Reported by the community against v0.13.4. 7 regression tests added (1340→1347).
- **Spinner hidden on initial load** of five standalone tool pages (`odt-to-pdf`, `odt-to-html`, `odt-to-markdown`, `ods-to-html`, `xlsx-to-ods`) — the "Converting…" spinner was visible on page load before any user action.

### Added

- **`LexicalToOdtOptions.orientation`** — was missing from the public API; lexical landscape was inaccessible alongside being broken at the styles.xml layer. Now exposed alongside the dimension fix above.

### Internal

- ESLint 10 migration; `sideEffects: false` declared in `package.json`; unified tool page scaffolding (States A/B/C, popup infrastructure, sample loading, error popup, HTML→ODT, markdown→ODT, lexical→ODT, and tiptap→ODT pathways wired); CodeQL ReDoS and XSS-via-exception fixes; `SECURITY.md` and `CONTRIBUTING.md` added for openCode badge eligibility; GitHub Actions workflow to auto-sync `main` to `gitlab.opencode.de`; GitLab sync hardened with idempotent remote and retry/backoff. Multiple Dependabot patch updates.

## [0.13.4] - 2026-05-05

### Added

- **`VERSION` runtime export** — odf-kit now exports a `VERSION` constant from the root entry point and from all 11 published sub-paths (`/odt`, `/reader`, `/ods`, `/ods-reader`, `/xlsx`, `/template`, `/typst`, `/docx`, `/markdown`, `/lexical`, `/html-normalizer`). Allows runtime consumers to determine which version of odf-kit they have loaded — useful for error reporting, telemetry, and feature detection. The constant's value is automatically derived from `package.json` at build time, so it stays in lockstep with the package version with no manual sync. Importing example: `import { VERSION } from "odf-kit"` (or from any sub-path).

### Changed

- **Tool page error reports now include the actual loaded version** — the live tool pages on githubnewbie0.github.io/odf-kit/tools/ no longer ship a hardcoded version string in their error-reporting code. Each page now imports `VERSION` from the same odf-kit module it uses for conversion, ensuring error reports always reflect the version of the code that ran. Previously, the displayed "Version: x.y.z" in auto-generated GitHub issues could lag behind the actual loaded code by several patch versions (see issue #10).
- **Landing page hero badge** is also now derived from `package.json` at build time and stays in sync with each release. No more stale badge versions on the landing page.

### Internal

- **`scripts/sync-version.js`** — new pre-build/prepare hook script. Reads `package.json` and writes `src/version.ts` (gitignored, regenerated on every build) plus updates the hero badge in `docs/index.html`. Wired into `npm run build` (so the generated TS file is up-to-date before `tsc` runs) and into `npm run prepare` (so fresh clones have the generated file before running `tsc` directly). Single source of truth for the version string going forward.

## [0.13.3] - 2026-05-04

### Fixed

- **Dependabot alert: marked OOM DoS** — bumped `marked` from 18.0.0 to 18.0.3 to address [GHSA — Marked Vulnerable to OOM Denial of Service via Infinite Recursion in marked Tokenizer](https://github.com/GitHubNewbie0/odf-kit/security/dependabot/26). The vulnerability allowed a 3-byte input sequence (`\x09\x0b\n`) to trigger infinite recursion in the marked tokenizer, leading to memory exhaustion and process crash. Affected applications using `markdownToOdt()` with untrusted Markdown input. Patched in marked 18.0.2; odf-kit v0.13.3 ships with marked 18.0.3 (the latest 18.x patch).

### Added

- **Dependabot version updates** — `.github/dependabot.yml` configures weekly automated PRs for npm dependency updates and monthly PRs for GitHub Actions version updates. Reduces lag between dependency patches and odf-kit lockfile updates. No effect on end-users.

## [0.13.2] - 2026-05-04

### Added

- **HTML5 normalizer for `htmlToOdt()`** — `htmlToOdt()`, `markdownToOdt()`, and the underlying `parseHtml()` now run input through a Tier 1 normalizer before parsing. The normalizer applies seven spec-grounded text transformations: empties `<script>` and `<style>` content; lowercases the doctype declaration; quotes unquoted boolean attributes (e.g. `<input checked>` → `<input checked="">`); quotes unquoted attribute values (e.g. `<a href=foo>` → `<a href="foo">`); self-closes 14 HTML5 void elements; decodes ~2,120 HTML5 named entities to Unicode; and escapes lone `&` in attribute values (e.g. `href="?a=1&b=2"` → `href="?a=1&amp;b=2"`). Good HTML5 input that previously produced silent empty output now converts correctly. Default behaviour for editor-generated polyglot HTML is unchanged — the normalizer is idempotent on already-polyglot input.
- **Substitution architecture** — `htmlToOdt()` and `markdownToOdt()` accept new `normalizer` and `parser` options. Pass `false` to skip normalization (when input is known polyglot/XHTML), or pass a custom function to substitute either stage. `tiptapToOdt()` does not expose these hooks because TipTap input is a JSON tree, not an HTML string. See `ADAPTERS.md` at the repo root for the architecture, naming conventions, and a worked parse5 adapter example.
- **`odfKitNormalizer`** — the default normalizer, exported from the root and from the new `odf-kit/html-normalizer` sub-export. The seven individual rules are also exported: `selfCloseVoidElements`, `decodeNamedEntities`, `emptyRawTextElements`, `lowercaseDoctype`, `quoteUnquotedBooleanAttributes`, `quoteUnquotedAttributeValues`, `escapeAttributeValueAmpersands`.
- **`odfKitParser`** — the default parser (a `Parser`-conforming wrapper around the existing `parseXml`), exported from the root.
- **Public types** — `ParsedHtmlTree`, `Parser`, `Normalizer` exported from the root for adapter authors. `NormalizerOption` and `ParserOption` are available via the `odf-kit/types` path for symmetric architectural use.
- **`OdtBaseOptions`** — base interface with shared fields (page format, orientation, margins, metadata, image resolution). `HtmlToOdtOptions` extends it and adds `normalizer` and `parser`. `TiptapToOdtOptions` extends `OdtBaseOptions` directly. No user-facing API change for code using the existing options.
- **`odf-kit/html-normalizer`** sub-export added.
- **`ADAPTERS.md`** at the repo root — documents the substitution architecture: philosophy, six naming conventions, the two-direction adapter principle, skip semantics, contract specifications, versioning promise, sibling-package design, and a complete worked parse5 adapter example.
- 183 new tests (1307 total, 28 test suites).

### Changed

- **`parseXml` now fails loudly on malformed input** — five tightenings: detects unclosed elements at end-of-input; rejects malformed attribute syntax that the normalizer didn't cover; rejects unescaped `&` in attribute values not followed by a valid XML entity or numeric reference; rejects `]]>` in text content outside CDATA sections; rejects mismatched closing tags. Previous behaviour was silent wrong output. Code that worked in v0.13.1 continues to work in v0.13.2 — the new errors surface latent bugs in inputs that were producing incorrect output. Treat the new errors as bugs in your input that v0.13.2 makes visible.
- **`package.json`** — `lexical` entry in `typesVersions` had a missing leading `./`; corrected.

### Migration

No code changes required for typical users. Default behaviour is preserved for editor-generated and polyglot input, and existing options work unchanged. Three situations may warrant attention:

- If your `htmlToOdt()` calls were silently producing empty or wrong output on hand-written HTML5, v0.13.2 fixes that automatically — the seven-rule normalizer handles void elements, named entities, boolean attributes, unquoted attribute values, ampersands in URLs, and other HTML5-vs-XHTML differences before parsing.
- If your input was triggering one of the malformed-input cases above, you'll now see an explicit error. This is the intended behavior — the previous silent corruption is the bug being fixed.
- If you were calling `tiptapToOdt()` with `normalizer` or `parser` in the options object, those properties were always ignored at runtime and are now compile-time errors. Remove them.

## [0.13.1] - 2026-04-22

### Added

- **`odtToMarkdown()` `embedImages` option** — pass `{ embedImages: true }` to embed images as base64 data URLs (`![alt](data:image/png;base64,...)`) instead of placeholder paths. Produces a fully self-contained Markdown file. Default behaviour unchanged. 4 new tests (1124 total).

## [0.13.0] - 2026-04-20

### Added

- **`htmlToOdt()` image support** — `<img>` elements are now embedded in the output `.odt` file. Base64 data URLs are decoded and embedded automatically. Remote URLs are resolved via the new `images` option (`Record<string, Uint8Array>`) or the new async `fetchImage` callback. Images without a resolution method are skipped silently. Inline images inside paragraphs and standalone block images are both supported. `<figure><img></figure>` is also handled.
- 7 new tests (1120 total, 25 test suites).

## [0.12.3] - 2026-04-18

### Added

- **ODT `settings.xml`** — `OdtDocument.save()` now generates `settings.xml` with sensible default view settings (zoom 100%, single-column layout, print view). LibreOffice requires the `xmlns:ooo` namespace on this file to recognise it as originating from an ODF-aware application.

### Fixed

- **ODT `settings.xml` missing `xmlns:ooo` namespace** — consistent with the ODS fix in v0.12.1.
- 6 new tests (1113 total, 25 test suites).

## [0.12.2] - 2026-04-18

### Internal

- Lexical-to-odt test suite added (29 tests). No user-facing changes.

## [0.12.1] - 2026-04-18

### Fixed

- **ODS freeze rows/columns not working in LibreOffice** — `settings.xml` was missing the `xmlns:ooo="http://openoffice.org/2004/office"` namespace declaration on the root element. LibreOffice uses its presence to recognise the settings file as originating from an ODF-aware application; without it, all view settings including freeze panes are silently ignored. Adding this single declaration resolves freeze rows and columns in LibreOffice 26.2 and earlier.
- 29 new tests (1107 total, 25 test suites).

## [0.12.0] - 2026-04-17

### Added

- **`lexicalToOdt()`** — Convert a Lexical `SerializedEditorState` to a valid `.odt` file. Available via `odf-kit/lexical`. Supports all Lexical node types used by Proton Docs: paragraphs, headings (h1–h6), blockquotes, code blocks, bullet/numbered/check lists, custom-list numbering styles (lower-alpha, upper-alpha, upper-roman), tables (with colSpan/rowSpan), links, autolinks, inline code, images (with async `fetchImage` callback and caption support), horizontal rules, hashtags, and line breaks.
- **`odf-kit/lexical`** sub-export added.
- **`ImageOptions.width` and `ImageOptions.height` made optional** — Previously required strings. Now optional to support images whose natural dimensions are unknown at generation time (e.g. Lexical images with `width: 0` / `height: 0` meaning 'inherit'). Existing callers passing explicit values are unaffected — non-breaking change.
- **`CellBuilder.addLink()`** — Add hyperlink runs inside table cells.
- **`CellBuilder.addLineBreak()`** — Insert line breaks inside table cells.
- **`CellBuilder.addImage()`** — Insert inline images inside table cells.
- **`console` and `atob` declared in `env.d.ts`** — Available in all supported environments (Node.js 22+, browsers, Deno, Bun, Cloudflare Workers).

## [0.11.0] - 2026-04-15

### Added

- **`odtToMarkdown()`** — Convert `.odt` files directly to Markdown. Returns a Markdown string. Available via `odf-kit/markdown`.
- **`modelToMarkdown()`** — Convert a pre-parsed `OdtDocumentModel` to Markdown. Use when you already have a model from `readOdt()` or want to share a single parse across multiple emitters.
- **`odf-kit/markdown`** sub-export added.
- **`MarkdownEmitOptions`** — `flavor: "gfm" | "commonmark"` (default: `"gfm"`) and `trackedChanges: "final" | "original" | "changes"` (default: `"final"`).
- **GFM flavor** — pipe tables with `---` separator row, `~~strikethrough~~`. Compatible with GitHub, GitLab, and most modern Markdown renderers.
- **CommonMark flavor** — tables emitted as plain text rows (no pipe syntax), strikethrough falls back to plain text.
- **Inline coverage:** bold (`**text**`), italic (`_text_`), bold+italic (`**_text_**`), strikethrough (`~~text~~`), underline (`<u>text</u>`), superscript (`<sup>text</sup>`), subscript (`<sub>text</sub>`), hyperlinks (`[text](url)`), hard line breaks (two trailing spaces + newline), images (`![alt](name)` placeholder).
- **Block coverage:** headings (levels 1–6), paragraphs (blank-line separated), unordered lists (`- `), ordered lists (`1. `), nested lists (2-space indent per level), tables (GFM pipe format), sections (body emitted directly), tracked changes.
- 19 new tests (1078 total, 24 test suites).

## [0.10.4] - 2026-04-14

### Fixed

- **ODS freeze rows/columns — `ViewId` and `ActiveTable` missing** — LibreOffice requires a `ViewId` item (`"view1"`) in the view entry and an `ActiveTable` item naming the active sheet. Without both, the entire view configuration is silently ignored and freeze panes have no effect. Both items are now emitted correctly.
- **`typesVersions` dropped in v0.10.3** — The `typesVersions` field added in v0.10.1 was accidentally omitted from the v0.10.3 `package.json`. Restored.
- 6 new freeze pane tests (1059 total).

## [0.10.3] - 2026-04-14

### Changed

- **`module-sync` exports condition added** — All sub-exports now include a `module-sync` condition alongside `import`. This improves compatibility with bundlers (webpack 5, rollup, vite) that need to load ESM packages synchronously in a CJS module graph. The underlying file is unchanged — both `import` and `module-sync` point to the same ESM output. Note: `require()` from a pure CJS Node.js runtime is still not supported; use dynamic `import()` instead.
- **`typesVersions` field added** — Fixes TypeScript sub-export resolution when `moduleResolution` is set to `"node"` (the legacy resolver). Previously, TypeScript could not find type declarations for `odf-kit/ods-reader` and other sub-exports in projects using older `tsconfig.json` settings. All ten sub-exports are now covered.

## [0.10.2] - 2026-04-13

### Fixed

- **ODS freeze rows/columns** — `freezeRows()` and `freezeColumns()` now work correctly in LibreOffice and other ODF-compliant spreadsheet applications. The root cause was a missing `ActiveSplitRange` config item in `settings.xml` — without it, LibreOffice silently ignores the freeze pane entirely. Additionally, both split axes (`HorizontalSplitMode` and `VerticalSplitMode`) and all four position items (`PositionLeft`, `PositionRight`, `PositionTop`, `PositionBottom`) are now always emitted with correct values, matching what LibreOffice itself writes when freezing panes.

## [0.10.1] - 2026-04-13

### Added

- **`typesVersions` field in `package.json`** — fixes TypeScript sub-export resolution when `moduleResolution` is set to `"node"` (the legacy resolver). All ten sub-exports covered.
- **Automatic error reporting to GitHub Issues via Cloudflare Worker** — the unified tool page's error path can now file structured issues automatically.
- **New guide page:** [Convert DOCX to ODT in JavaScript](https://githubnewbie0.github.io/odf-kit/guides/docx-to-odt.html). Landing page rewritten to cover all eleven modes; all 7 tool pages linked from README and landing page footer.

## [0.10.0] - 2026-04-12

### Added

- **`docxToOdt()`** — Convert `.docx` files directly to `.odt`. Pure ESM, zero new dependencies, runs in Node.js 22+ and browsers. No CommonJS, no LibreOffice, no intermediate HTML step. Available via `odf-kit/docx`.
- **Native DOCX parser** — Reads the full DOCX ZIP structure: `word/document.xml`, `word/styles.xml`, `word/numbering.xml`, `word/_rels/document.xml.rels`, `word/footnotes.xml`, `word/endnotes.xml`, `word/header*.xml`, `word/footer*.xml`, `word/settings.xml`, `word/media/*`, `docProps/core.xml`.
- **Content preserved:** paragraphs, headings (style-name and outlineLvl detection), bold, italic, underline, strikethrough, superscript/subscript, small caps, all caps, font size, font family, text color, highlight color, text alignment, paragraph spacing (before/after), line height, indentation (left, right, first-line/hanging), bullet lists, numbered lists (decimal, roman, alpha), nested lists, tables (column widths, merged cells — colSpan and rowSpan, cell background color, vertical alignment), hyperlinks (external and internal anchor), bookmarks (two-pass cross-paragraph resolution), images (actual EMU dimensions, not defaulted to 10cm), page layout (size, margins, orientation from `w:sectPr`), headers and footers, footnotes and endnotes, page breaks, tabs, line breaks, tracked changes (final-text mode — insertions included, deletions skipped).
- **Metadata** — title, creator, description read from `docProps/core.xml` (Dublin Core / OCP core properties).
- **Style inheritance** — `w:basedOn` chain walked at conversion time; each style layer correctly overrides its parent.
- **Complex fields** — `w:fldChar`/`w:instrText` HYPERLINK fields handled via state machine in addition to `w:hyperlink` elements. `w:fldSimple` fields (including in headers/footers) also handled.
- **`w:pict` legacy VML images** — Dimensions parsed from `v:shape style` attribute; image bytes loaded via `v:imagedata r:id`.
- **`w:sdt` structured document tags** — Always unwrapped and processed; checkboxes rendered as ☐/☑.
- **`pageBreakBefore`** paragraph property respected — emits a page break before the affected paragraph.
- **`DocxToOdtOptions`** — `pageFormat`, `orientation`, `preservePageLayout` (default: true), `styleMap` (custom style name → heading level), `metadata` override.
- **`DocxToOdtResult`** — `{ bytes: Uint8Array, warnings: string[] }`. Warnings report content that could not be fully converted (unrecognised fields, missing images, mid-document section breaks, etc.).
- **`odf-kit/docx`** sub-export added.
- **Deprecates** `@odf-kit/docx-to-odt` (CommonJS, browser-incompatible) — use `odf-kit/docx` instead.
- Spec-validated against ECMA-376 5th edition Part 1 (WordprocessingML). Every XSD schema element verified against the authoritative spec PDF.
- 117 new tests (1053 total, 23 test suites).

## [0.9.9] - 2026-04-11

### Added

- **`xlsxToOds()`** — Convert an `.xlsx` file to an `.ods` file. Available via `odf-kit/xlsx`. Zero new dependencies — parses XLSX XML directly using fflate (already present) and odf-kit's existing XML parser.
- **XLSX parser** — Reads `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/sharedStrings.xml`, `xl/styles.xml`, and `xl/worksheets/sheet*.xml`. No dependency on SheetJS or any external library.
- **Cell types supported:** string, number, boolean, date (with Excel serial → `Date` conversion including Lotus 1900 leap year bug correction), formula (cached result + formula string), error (as string).
- **Date detection** — Built-in XLSX date format IDs (14–17, 22, 27–36, 45–47, 50–58) plus custom format code analysis.
- **Merged cells** — `colSpan`/`rowSpan` preserved via `<mergeCells>` parsing.
- **Freeze rows/columns** — Detected from `<pane state="frozen">` in sheet XML.
- **Multi-sheet workbooks** — All sheets converted in tab order.
- **`readXlsx()`** — Lower-level function returning an `XlsxWorkbook` intermediate model. Exported from `odf-kit/xlsx` for callers who need the parsed model directly.
- **`odf-kit/xlsx`** sub-export added.
- Supports `.xlsx` and `.xlsm` (macro-enabled, same XML structure). Does not support legacy `.xls` (binary) or `.xlsb` (binary XML).
- 47 new tests (936 total).

## [0.9.8] - 2026-04-10

### Added

- **`readOds()`** — Parse an ODS file into a structured `OdsDocumentModel`. Returns typed JavaScript values — `string`, `number`, `boolean`, `Date` — never display-formatted strings. Available via `odf-kit/ods-reader`.
- **`odsToHtml()`** — Convert an ODS file directly to an HTML string. Each sheet rendered as a `<table>` with inline styles. Available via `odf-kit/ods-reader`.
- **`OdsDocumentModel`** — sheets → rows → cells with `value`, `type`, `formula?`, `displayText?`, `colSpan?`, `rowSpan?`, `formatting?`.
- **Cell types:** `"string"`, `"float"`, `"date"`, `"boolean"`, `"formula"`, `"empty"`, `"covered"`.
- **Formula cells** — `value` is the cached result, `formula` is the original formula string (e.g. `"=SUM(A1:A10)"`).
- **Merged cell handling** — primary cell has `colSpan`/`rowSpan`, covered cells have `type: "covered"` and `value: null` at correct physical column indices.
- **Cell formatting** — `OdsCellFormatting` with bold, italic, underline, fontSize, fontFamily, color, backgroundColor, textAlign, verticalAlign, numberFormat, dateFormat. Set `includeFormatting: false` for faster parsing when only values are needed.
- **Sheet metadata** — tab color, freeze rows/columns read from settings.xml.
- **Document metadata** — title, creator, description from meta.xml.
- **`odf-kit/ods-reader`** sub-export added.
- **`odf-kit/odt-reader`** alias added for `odf-kit/reader` — consistent naming with `odf-kit/ods-reader`.
- 40 new tests (889 total).

## [0.9.7] - 2026-04-10

### Added

- **Number formats** — `numberFormat` option on `OdsCellOptions` for professional numeric display. Formats: `"integer"` (1,234), `"decimal:N"` (1,234.56), `"percentage"` / `"percentage:N"` (12.34%), `"currency:CODE"` / `"currency:CODE:N"` (€1,234.56). Applies at row level (default for all cells) or per cell. Style deduplication — identical formats share one ODF style element.
- **Percentage cells** — `type: "percentage"` on `OdsCellObject`. Stores raw decimal, displays as percentage.
- **Currency cells** — `type: "currency"` on `OdsCellObject` with `numberFormat: "currency:CODE"`. Supports 30+ ISO 4217 currency codes with correct symbols.
- **Merged cells** — `colSpan` and `rowSpan` on `OdsCellObject`. Automatically emits `table:covered-table-cell` elements for spanned positions. Supports combined colSpan + rowSpan and merges at any column position.
- **Freeze rows/columns** — `sheet.freezeRows(N)` and `sheet.freezeColumns(N)` on `OdsSheet`. Generates `settings.xml` in the ODS ZIP with LibreOffice-compatible freeze configuration. `settings.xml` only emitted when at least one sheet has freeze settings.
- **Hyperlinks in ODS cells** — `href` on `OdsCellObject`. Cell text rendered as `text:a` link with `xlink:href`. `xmlns:xlink` namespace declared on document root.
- **Sheet tab color** — `sheet.setTabColor(color)` on `OdsSheet`. Accepts hex (`"#FF0000"`) or CSS named colors. Emits `table:tab-color` on the sheet's table style.
- **`OdsCellType`** exported from public API.
- 32 new tests (849 total).

## [0.9.6] - 2026-04-10

### Added

- **`tiptapToOdt()`** — Convert TipTap/ProseMirror JSON directly to ODT. Accepts the JSON object returned by `editor.getJSON()` in TipTap and returns a valid `.odt` file as `Uint8Array`. No dependency on `@tiptap/core` — walks the JSON tree as a plain object.
- **Supported block nodes:** `doc`, `paragraph`, `heading` (levels 1–6), `bulletList`, `orderedList`, `listItem` (nested), `blockquote`, `codeBlock`, `horizontalRule`, `hardBreak`, `image`, `table`, `tableRow`, `tableCell`, `tableHeader`.
- **Supported marks:** `bold`, `italic`, `underline`, `strike`, `code`, `link`, `textStyle` (color, fontSize, fontFamily), `highlight`, `superscript`, `subscript`.
- **Image support:** Data URIs decoded and embedded directly. Other URLs looked up in the `images` option (`Record<src, Uint8Array>`). Unknown URLs emit a placeholder paragraph.
- **`unknownNodeHandler`** callback in `TiptapToOdtOptions` — handle custom TipTap extensions without waiting for odf-kit to add support.
- **`TiptapNode`**, **`TiptapMark`**, **`TiptapToOdtOptions`** types exported.
- All `HtmlToOdtOptions` apply (page format, margins, orientation, metadata).
- 31 new tests (817 total).

## [0.9.5] - 2026-04-09

### Added

- **`markdownToOdt()`** — Convert Markdown directly to ODT. Accepts any CommonMark Markdown string and returns a valid `.odt` file as `Uint8Array`. Supports all `HtmlToOdtOptions` (page format, margins, orientation, metadata). Internally converts Markdown → HTML via `marked`, then HTML → ODT via `htmlToOdt()`.
- **`marked`** added as first runtime dependency (23kB, zero transitive dependencies).
- 17 new tests.

## [0.9.4] - 2026-04-06

### Fixed

- **ODS datetime detection** — `Date` objects with a nonzero UTC time component now render as datetime (`YYYY-MM-DDTHH:MM:SS`) rather than date-only (`YYYY-MM-DD`). Auto-detected: if `getUTCHours()`, `getUTCMinutes()`, `getUTCSeconds()`, or `getUTCMilliseconds()` are nonzero, the cell uses `office:date-value` with full datetime format and a matching `number:date-style`.
- **ODS formula namespace** — Added `xmlns:of="urn:oasis:names:tc:opendocument:xmlns:of:1.2"` to the `office:document-content` root element. Previously the `of:` prefix used in formula values was undeclared, causing LibreOffice to display `Err:510` in formula cells.

## [0.9.3] - 2026-04-04

### Notes

- Same-day re-publish of v0.9.2 with no functional changes. The user-facing additions (`htmlToOdt()`, `addLineBreak()`, `ParagraphOptions.borderBottom`) are documented under v0.9.2.

## [0.9.2] - 2026-04-05

### Added

- **`htmlToOdt()`** — Convert HTML to ODT. Accepts any HTML string (full document or fragment) and returns a valid `.odt` file as `Uint8Array`. Supports headings (h1–h6), paragraphs, bold, italic, underline, strikethrough, lists (ordered and unordered, nested), tables, hyperlinks, blockquotes, code blocks, horizontal rules, and inline CSS (color, font-size, font-family, text-align, background-color on cells).
- **Page format presets** — `A4` (default), `letter`, `legal`, `A3`, `A5`. Individual margin overrides apply on top of preset defaults.
- **`HtmlToOdtOptions`** — `pageFormat`, `orientation`, `marginTop/Bottom/Left/Right`, `metadata` (title, creator, description).
- **`addLineBreak()`** on `ParagraphBuilder` — inserts a `text:line-break` within a paragraph.
- **`borderBottom`** on `ParagraphOptions` — bottom border on a paragraph (useful for horizontal rules and section dividers).
- 62 new tests (769 total).

## [0.9.1] - 2026-04-04

### Fixed

- Added `"./ods"` sub-export to `package.json` exports map. v0.9.0 was published without this entry, making `import { OdsDocument } from "odf-kit/ods"` fail with a module resolution error.

## [0.9.0] - 2026-04-04

### Added

- **ODS spreadsheet generation** — `OdsDocument` and `OdsSheet` for creating `.ods` files.
- **`OdsDocument`** — `addSheet(name)`, `setDateFormat()`, `save()`.
- **`OdsSheet`** — `addRow(values, options?)`, `setColumnWidth(index, width)`, `setRowHeight(index, height)`.
- **Auto-typed cells** — `number` → float, `Date` → date, `boolean` → boolean, `null`/`undefined` → empty. String values are always string type; formula cells require explicit `{ value, type: "formula" }`.
- **Date formatting** — Three built-in formats: `"YYYY-MM-DD"` (ISO, default), `"DD/MM/YYYY"` (European), `"MM/DD/YYYY"` (US). Set document-level default via `setDateFormat()` or override per-cell via `dateFormat` in cell options.
- **Cell formatting** — `bold`, `italic`, `fontSize`, `fontFamily`, `color`, `backgroundColor`, `border`, `borderTop/Bottom/Left/Right`, `align`, `verticalAlign`, `padding`, `wrap`.
- **Row formatting** — Pass formatting options as second argument to `addRow()` — applies to all cells in the row as defaults. Cell-level options override row defaults.
- **Multiple sheets** — `addSheet()` creates additional tabs.
- **Style deduplication** — Identical cell styles across all sheets share a single ODF style element.
- **Package restructure** — New sub-exports: `odf-kit/odt`, `odf-kit/ods`, `odf-kit/template`, `odf-kit/reader`, `odf-kit/typst`. Existing `import { OdtDocument } from "odf-kit"` continues to work unchanged.
- 57 new tests (707 total).

## [0.8.5] - 2026-03-30

### Fixed

- **CodeQL security alerts** in template and reader modules.

## [0.8.4] - 2026-04-03

### Fixed

- **ReDoS in healer/replacer** — Replaced catastrophic backtracking regex patterns with linear alternatives.
- **Double-escaping in xml-parser** — Fixed entity double-encoding when parsing XML with pre-escaped content.
- **CI permissions** — Tightened GitHub Actions workflow permissions.

## [0.8.3] - 2026-03-26

### Added

- **Image wrap mode** — `wrapMode: "left" | "right" | "none"` on `ImageOptions`. Left/right wrap positions the image with text flowing around it. Requires graphic style subsystem (new in this release).
- **Image margins** — `marginTop`, `marginBottom`, `marginLeft`, `marginRight` on `ImageOptions`.
- **Image border** — `border` on `ImageOptions` (CSS shorthand, e.g. `"0.5pt solid #000000"`).
- **Image opacity** — `opacity` on `ImageOptions` (0–1).

## [0.8.2] - 2026-03-26

### Added

- **Image accessibility** — `alt` → `<svg:title>`, `description` → `<svg:desc>` inside `draw:frame`.
- **`name`** override for `draw:name` on images.
- **`anchor: "page"`** support on `ImageOptions`.
- 6 new tests.

## [0.8.1] - 2026-03-20

### Changed

- **README overhaul** — Full rewrite covering all four modes (build, fill, read, typst). Added Guides section with links to all guide and tool pages.
- Fixed `package.json` description field.
- Fixed dev vulnerabilities (ajv, flatted).

## [0.8.0] - 2026-03-20

### Added

- **Typst emitter** — `odtToTypst()` and `modelToTypst()` via new `odf-kit/typst` sub-export. Converts ODT files to [Typst](https://typst.app) markup. Zero-dependency, pure TypeScript, browser-safe. Returns a `.typ` string.

## [0.7.0] - 2026-03-15

### Added

- **ODT reader** — `readOdt()` parses `.odt` files into a structured `OdtDocumentModel`. Tier 1 (raw XML), Tier 2 (semantic model), and Tier 3 (rendered output). Available via `odf-kit/reader`.
- **`odtToHtml()`** — Convert ODT to an HTML string.
- **HTML renderer** — Full fidelity rendering of headings, paragraphs, formatting, lists, tables, images (as base64 data URIs), hyperlinks.

### Changed

- **`BodyNode` discriminated union expanded** (TypeScript-level breaking change): `SectionNode` and `TrackedChangeNode` added as new members. Consumer code performing exhaustive switches on `BodyNode.kind` without a `default:` clause will fail to compile until those cases are handled. No runtime behavior change. Minor version bump per pre-1.0 semver convention.

## [0.6.0] - 2026-03-15

### Added

- **ODT reader Tier 2 — styled HTML output** — Colors, fonts, images, notes, bookmarks, and field references now flow through to the rendered HTML. Significant fidelity improvement over the Tier 1 output shipped in v0.5.0.

## [0.5.2] - 2026-03-07

### Fixed

- **Reader: paragraph-level bold/italic now applied** — `styles.xml` is now integrated with `content.xml` style resolution.

## [0.5.1] - 2026-03-06

### Fixed

- **Template engine** — 7 bug fixes: tag boundary parsing, nested empty spans, meta.xml processing.
- **Reader** — 7 bug fixes: single-quoted attributes, numeric character references, CharStyle tri-state, styles.xml integration, HTML5 charset handling.

### Added

- **OASIS ODF Validator in CI** — generated output is now validated against the ODF spec on every push. 410 tests passing.

## [0.5.0] - 2026-03-06

### Added

- **ODT reader (Tier 1)** — `readOdt()` and `odtToHtml()`, available via the new `odf-kit/reader` sub-export. Tier 1 returns the raw XML model; Tier 2 (styled HTML) follows in v0.6.0; Tier 3 (full fidelity) follows in v0.7.0.
- New guide pages: browser usage, government usage, docxtemplater comparison, LibreOffice alternatives.
- `robots.txt` and updated sitemap.

## [0.4.0] - 2026-03-02

### Added

- **Browser support** — odf-kit now runs in browsers in addition to Node.js. Required minor build configuration changes (`env.d.ts` for DOM globals, dual tsconfig setup for source vs tests). README updated with browser usage examples. Browser-test fixture added under `browser-test/`.

## [0.3.0] - 2026-02-23

### Added

- **Template engine** — Fill existing `.odt` templates with data using `fillTemplate()`. Replaces `{placeholders}` with values from a data object.
- **Simple replacement** — `{tag}` placeholders with automatic XML escaping.
- **Loops** — `{#items}...{/items}` repeats content for each array item.
- **Conditionals** — `{#showSection}...{/showSection}` includes or removes content.
- **Dot notation** — `{user.address.city}` resolves nested object paths.
- **Placeholder healer** — Reassembles placeholders fragmented by LibreOffice across multiple `<text:span>` elements.
- **Header/footer templates** — Placeholders in `styles.xml` processed alongside `content.xml`.
- 120 new tests (222 total).

## [0.2.0] - 2026-02-23

### Added

- **Advanced text formatting** — Underline, strikethrough, superscript, subscript, highlight color (hex and named CSS colors).
- **Hyperlinks** — External URLs (`https://...`) and internal bookmark links (`#name`). Optional text formatting on links.
- **Bookmarks** — `addBookmark(name)` on `ParagraphBuilder`.
- **Images** — Embedded PNG, JPEG, GIF, SVG, WebP, BMP, TIFF. Standalone (paragraph anchor) or inline (as-character). Stored in ZIP under `Pictures/` with correct MIME types in manifest.
- **`draw` and `xlink` namespaces** added to content.xml.

### Changed

- **Replaced jszip with fflate** — Zero transitive runtime dependencies. Faster, smaller (~8kB). MIT license.

## [0.1.0] - 2026-02-11

Initial release. Complete ODT generation support.

### Added

- Core ODF ZIP packaging, XML generation, namespace management, manifest, metadata.
- Paragraphs, headings (levels 1–6), text formatting (bold, italic, font size, color).
- Tables, page layout, headers/footers, page breaks, lists, tab stops.
- Method chaining. Full TypeScript types. ESM-only, Node.js 22+. 102 tests.

[Unreleased]: https://github.com/GitHubNewbie0/odf-kit/compare/v0.15.1...HEAD
[0.15.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.15.1
[0.15.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.15.0
[0.14.6]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.6
[0.14.5]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.5
[0.14.4]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.4
[0.14.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.3
[0.14.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.2
[0.14.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.1
[0.14.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.14.0
[0.13.14]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.14
[0.13.13]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.13
[0.13.12]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.12
[0.13.11]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.11
[0.13.10]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.10
[0.13.9]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.9
[0.13.8]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.8
[0.13.7]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.7
[0.13.6]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.6
[0.13.5]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.5
[0.13.4]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.4
[0.13.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.3
[0.13.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.2
[0.13.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.1
[0.13.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.13.0
[0.12.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.12.3
[0.12.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.12.2
[0.12.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.12.1
[0.12.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.12.0
[0.11.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.11.0
[0.10.4]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.10.4
[0.10.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.10.3
[0.10.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.10.2
[0.10.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.10.1
[0.10.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.10.0
[0.9.9]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.9
[0.9.8]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.8
[0.9.7]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.7
[0.9.6]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.6
[0.9.5]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.5
[0.9.4]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.4
[0.9.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.3
[0.9.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.2
[0.9.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.1
[0.9.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.9.0
[0.8.5]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.5
[0.8.4]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.4
[0.8.3]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.3
[0.8.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.2
[0.8.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.1
[0.8.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.8.0
[0.7.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.7.0
[0.6.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.6.0
[0.5.2]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.5.2
[0.5.1]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.5.1
[0.5.0]: https://www.npmjs.com/package/odf-kit/v/0.5.0
[0.4.0]: https://www.npmjs.com/package/odf-kit/v/0.4.0
[0.3.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.3.0
[0.2.0]: https://www.npmjs.com/package/odf-kit/v/0.2.0
[0.1.0]: https://github.com/GitHubNewbie0/odf-kit/releases/tag/v0.1.0
