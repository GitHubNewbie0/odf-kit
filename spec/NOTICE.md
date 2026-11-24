# spec/ — notices and provenance

This directory holds artifacts derived from specifications (OASIS OpenDocument
and the others listed below) and one verbatim excerpt file. This file is the
single place for notices and annotations about everything here.

## ODF 1.4 derived files

These files are generated from the three ODF 1.4 RelaxNG schemas by
`tools/extract-odf-grammar.mjs`. Regenerate them; never edit them by hand.

| File                  | Produced by                     | Derived from                               |
| --------------------- | ------------------------------- | ------------------------------------------ |
| `odf-elements.json`   | `tools/extract-odf-grammar.mjs` | the ODF 1.4 main, manifest and dsig `.rng` |
| `odf-attributes.json` | `tools/extract-odf-grammar.mjs` | the ODF 1.4 main, manifest and dsig `.rng` |
| `odf-datatypes.json`  | `tools/extract-odf-grammar.mjs` | the ODF 1.4 main, manifest and dsig `.rng` |

Source: Open Document Format for Office Applications (OpenDocument) Version
1.4, OASIS Standard, 6 October 2025, schemas at
https://docs.oasis-open.org/office/OpenDocument/v1.4/os/schemas/. Each
schema's header reads "Copyright (c) OASIS Open 2025. All Rights Reserved."

## OASIS copyright notice and Notices (applies to all ODF-derived files in this directory, ODF 1.4)

Reproduced verbatim from the originals in the maintainer's internal source
repository (HTML tags dropped, no other change):

(a) The copyright notice, from the header comment of
`odf-kit-internal/spec/odf-1.4/schemas/OpenDocument-v1.4-schema.rng` (l.6):

```text
Copyright (c) OASIS Open 2025. All Rights Reserved.
```

(b) The Notices section of
`odf-kit-internal/spec/odf-1.4/OpenDocument-v1.4-os-part3-schema.html` (l.693–713):

```text
Notices

Copyright © OASIS Open 2025. All Rights Reserved.

All capitalized terms in the following text have the meanings assigned to them in the OASIS Intellectual Property Rights Policy (the "OASIS IPR Policy"). The full Policy may be found at the OASIS website.

This document and translations of it may be copied and furnished to others, and derivative works that comment on or otherwise explain it or assist in its implementation may be prepared, copied, published, and distributed, in whole or in part, without restriction of any kind, provided that the above copyright notice and this section are included on all such copies and derivative works. However, this document itself may not be modified in any way, including by removing the copyright notice or references to OASIS, except as needed for the purpose of developing any document or deliverable produced by an OASIS Technical Committee (in which case the rules applicable to copyrights, as set forth in the OASIS IPR Policy, must be followed) or as required to translate it into languages other than English.

The limited permissions granted above are perpetual and will not be revoked by OASIS or its successors or assigns.

This document and the information contained herein is provided on an "AS IS" basis and OASIS DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTY THAT THE USE OF THE INFORMATION HEREIN WILL NOT INFRINGE ANY OWNERSHIP RIGHTS OR ANY IMPLIED WARRANTIES OF MERCHANTABILITY OR FITNESS FOR A PARTICULAR PURPOSE.

As stated in the OASIS IPR Policy, the following three paragraphs in brackets apply to OASIS Standards Final Deliverable documents (Committee Specification, OASIS Standard, or Approved Errata).

[OASIS requests that any OASIS Party or any other party that believes it has patent claims that would necessarily be infringed by implementations of this OASIS Standards Final Deliverable, to notify OASIS TC Administrator and provide an indication of its willingness to grant patent licenses to such patent claims in a manner consistent with the IPR Mode of the OASIS Technical Committee that produced this deliverable.]

[OASIS invites any party to contact the OASIS TC Administrator if it is aware of a claim of ownership of any patent claims that would necessarily be infringed by implementations of this OASIS Standards Final Deliverable by a patent holder that is not willing to provide a license to such patent claims in a manner consistent with the IPR Mode of the OASIS Technical Committee that produced this OASIS Standards Final Deliverable. OASIS may include such claims on its website, but disclaims any obligation to do so.]

[OASIS takes no position regarding the validity or scope of any intellectual property or other rights that might be claimed to pertain to the implementation or use of the technology described in this OASIS Standards Final Deliverable or the extent to which any license under such rights might or might not be available; neither does it represent that it has made any effort to identify any such rights. Information on OASIS' procedures with respect to rights in any document or deliverable produced by an OASIS Technical Committee can be found on the OASIS website. Copies of claims of rights made available for publication and any assurances of licenses to be made available, or the result of an attempt made to obtain a general license or permission for the use of such proprietary rights by implementers or users of this OASIS Standards Final Deliverable, can be obtained from the OASIS TC Administrator. OASIS makes no representation that any information or list of intellectual property rights will at any time be complete, or that any claims in such list are, in fact, Essential Claims.]

The name "OASIS" is a trademark of OASIS, the owner and developer of this specification, and should be used only to refer to the organization and its official outputs. OASIS welcomes reference to, and implementation and use of, specifications, while reserving the right to enforce its marks against misleading uses. Please see https://www.oasis-open.org/policies-guidelines/trademark/ for above guidance.
```

## CommonMark 0.29 and GFM 0.29-gfm excerpts

`citations/markdown-cm-0.29-gfm-0.29.txt` holds excerpts of two specifications
that the Markdown emitter and its tests cite:

- CommonMark Spec, Version 0.29 (2019-04-06), by John MacFarlane:
  https://spec.commonmark.org/0.29/
- GitHub Flavored Markdown Spec, Version 0.29-gfm (2019-04-06), based on
  the CommonMark Spec by John MacFarlane: https://github.github.com/gfm/

Both are licensed under the Creative Commons Attribution-ShareAlike 4.0
International License (CC BY-SA 4.0),
https://creativecommons.org/licenses/by-sa/4.0/. Their licence statements,
quoted verbatim from the text copies the excerpts were taken from (`cm.txt`
l.123–135 and `gfm.txt` l.121–127), are:

    <a rel="license"
       href="http://creativecommons.org/licenses/by-sa/4.0/"><img alt="Creative
       Commons BY-SA" style="border-width:0"
       src="https://i.creativecommons.org/l/by-sa/4.0/80x15.png"
       /><span xmlns:dct="http://purl.org/dc/terms/"
       href="http://purl.org/dc/dcmitype/Text" property="dct:title"
       rel="dct:type">CommonMark Spec by
       <a xmlns:cc="http://creativecommons.org/ns#"
       href="http://spec.commonmark.org" property="cc:attributionName"
       rel="cc:attributionURL">John MacFarlane is licensed under a
       <a rel="license"
       href="http://creativecommons.org/licenses/by-sa/4.0/">Creative
       Commons Attribution-ShareAlike 4.0 International License.

      This formal specification is based on the
      CommonMark Spec by
      John MacFarlane and licensed under
      <a rel="license"
       href="http://creativecommons.org/licenses/by-sa/4.0/">
        <img style="vertical-align:middle" alt="Creative Commons BY-SA" style="border-width:0"
       src="https://i.creativecommons.org/l/by-sa/4.0/80x15.png"/>

`spec/citations/markdown-cm-0.29-gfm-0.29.txt` is a verbatim, unmodified
excerpt under CC BY-SA 4.0, not Apache-2.0. Each excerpt in it is headed by
its section number and its line range in `cm.txt` or `gfm.txt`.

## Prose index (`prose-index/`)

These files are a pointer index over the prose of the specifications listed
below: section numbers, titles, heading levels, anchors and line ranges, and
for ODF a map from each element and attribute name of the ODF 1.4 grammar to
the sections that define and mention it. They hold no prose. They are
generated by `tools/build-prose-index.mjs` from the verbatim sources in the
maintainer's internal source repository (`odf-kit-internal/spec/`); the script
stops if a source's sha256 differs from the value its provenance record holds,
and each file's `_generated` header records the paths and sha256 values it
matched. Regenerate them; never edit them by hand.

| File                          | Produced by                    | Derived from                                                                     |
| ----------------------------- | ------------------------------ | -------------------------------------------------------------------------------- |
| `prose-index/odf-part1.json`  | `tools/build-prose-index.mjs`  | ODF 1.4 Part 1 (Introduction), OASIS Standard, HTML rendering                    |
| `prose-index/odf-part2.json`  | `tools/build-prose-index.mjs`  | ODF 1.4 Part 2 (Packages), OASIS Standard, HTML rendering                        |
| `prose-index/odf-part3.json`  | `tools/build-prose-index.mjs`  | ODF 1.4 Part 3 (OpenDocument Schema), OASIS Standard, HTML rendering             |
| `prose-index/odf-part4.json`  | `tools/build-prose-index.mjs`  | ODF 1.4 Part 4 (OpenFormula), OASIS Standard, HTML rendering                     |
| `prose-index/odf-names.json`  | `tools/build-prose-index.mjs`  | ODF 1.4 Parts 1–4 HTML, keyed by the names in `odf-elements.json`/`odf-attributes.json` |
| `prose-index/whatwg-html.json`  | `tools/build-prose-index.mjs` | WHATWG HTML Living Standard (`html-spec.html`, lines of `html-spec.txt`)         |
| `prose-index/whatwg-url.json`   | `tools/build-prose-index.mjs` | WHATWG URL Living Standard (`url-spec.html`, lines of `url-spec.txt`)            |
| `prose-index/whatwg-infra.json` | `tools/build-prose-index.mjs` | WHATWG Infra Living Standard (`infra-spec.html`, lines of `infra-spec.txt`)      |
| `prose-index/commonmark.json`   | `tools/build-prose-index.mjs` | CommonMark Spec 0.29 (`commonmark-0.29.html`, lines of `cm.txt`)                 |
| `prose-index/gfm.json`          | `tools/build-prose-index.mjs` | GitHub Flavored Markdown Spec 0.29-gfm (`gfm-spec.html`, lines of `gfm.txt`)     |

**ODF files** (`odf-part1.json` … `odf-part4.json`, `odf-names.json`): derived
from OASIS ODF 1.4 and covered by the "OASIS copyright notice and Notices"
section above, which applies to all ODF-derived files in this directory.

**WHATWG files** (`whatwg-html.json`, `whatwg-url.json`, `whatwg-infra.json`):
derived from WHATWG Living Standards licensed under the Creative Commons
Attribution 4.0 International License (CC BY 4.0),
https://creativecommons.org/licenses/by/4.0/. Each standard's licence
statement, quoted verbatim from the on-disk copies in the internal source
repository (HTML tags dropped from the `.html` line, no other change):

`odf-kit-internal/spec/whatwg/html-spec.html` l.109020–109022:

```text
  Copyright © WHATWG (Apple, Google, Mozilla, Microsoft). This work is licensed under a Creative Commons Attribution 4.0
  International License. To the extent portions of it are incorporated into source code, such
  portions in the source code are licensed under the BSD 3-Clause License instead.
```

`odf-kit-internal/spec/whatwg/url-spec.txt` l.6430–6432:

```text
   Copyright © WHATWG (Apple, Google, Mozilla, Microsoft). This work is licensed under a Creative Commons Attribution 4.0
International License. To the extent portions of it are incorporated into source code, such
portions in the source code are licensed under the BSD 3-Clause License instead.
```

`odf-kit-internal/spec/whatwg/infra-spec.txt` l.3443–3445:

```text
   Copyright © WHATWG (Apple, Google, Mozilla, Microsoft). This work is licensed under a Creative Commons Attribution 4.0
International License. To the extent portions of it are incorporated into source code, such
portions in the source code are licensed under the BSD 3-Clause License instead.
```

**CommonMark and GFM files** (`commonmark.json`, `gfm.json`): derived from the
CommonMark Spec 0.29 by John MacFarlane and the GitHub Flavored Markdown Spec
0.29-gfm, both licensed under CC BY-SA 4.0 (their licence statements are
quoted verbatim in the "CommonMark 0.29 and GFM 0.29-gfm excerpts" section
above). `prose-index/commonmark.json` and `prose-index/gfm.json` are under
CC BY-SA 4.0, not Apache-2.0.

## Typst v0.15.1 derived files

These files are generated by `tools/extract-typst-syntax.mjs` from the source
code and reference documentation of Typst at a pinned version, and from the
parts of Rust's standard library that Typst's source at that version relies
on. Regenerate them; never edit them by hand.

| File               | Produced by                      | Derived from                                                                         |
| ------------------ | -------------------------------- | ------------------------------------------------------------------------------------ |
| `typst-syntax.json` | `tools/extract-typst-syntax.mjs` | Typst v0.15.1: files under `crates/typst-syntax/`, `crates/typst-eval/`, `crates/typst-library/`, `crates/typst-macros/`, `crates/typst-realize/`, `crates/typst-layout/`, `.github/` and `docs/`; Rust 1.95.0: files under `library/core/` |
| `typst-syntax.md`   | `tools/extract-typst-syntax.mjs` | the same rows as `typst-syntax.json`                                                 |

Source: Typst, https://github.com/typst/typst, tag `v0.15.1`, commit
`9dfd3a08500b7896045f907433cf7b4b02434fad`. Typst is licensed under the Apache
License, Version 2.0. Its `LICENSE` and `NOTICE` at that tag are kept,
unaltered, beside the texts in the maintainer's internal source repository,
with the sha256 values recorded in `odf-kit-internal/spec/typst/PROVENANCE.md`:

- `odf-kit-internal/spec/typst/v0.15.1/LICENSE` (sha256
  `62c7a1e35f56406896d7aa7ca52d0cc0d272ac022b5d2796e7d6905db8a3636a`)
- `odf-kit-internal/spec/typst/v0.15.1/NOTICE` (sha256
  `1778244777547c281b6f5fa9fc0c18ab21f8d4491c803f64e09046800f5fcb26`)

Source: Rust, https://github.com/rust-lang/rust, tag `1.95.0`: the toolchain
that Typst's release workflow installs at the commit above
(`.github/workflows/release.yml` in the Typst texts). The rows cite only parts
of Rust's standard library (`library/core/`) that Typst's source at that
commit relies on. Rust's `COPYRIGHT` states that, except as otherwise noted,
Rust is licensed under the Apache License, Version 2.0 or the MIT license, at
your option. Its `COPYRIGHT`, `LICENSE-APACHE` and `LICENSE-MIT` at that tag
are kept, unaltered, beside the texts in the maintainer's internal source
repository, with the sha256 values recorded in
`odf-kit-internal/spec/rust/PROVENANCE.md`:

- `odf-kit-internal/spec/rust/1.95.0/COPYRIGHT` (sha256
  `172020dbfd5b53a226dfde77616190a48dcff519b0bc0e6deb91a8450782c4af`)
- `odf-kit-internal/spec/rust/1.95.0/LICENSE-APACHE` (sha256
  `62c7a1e35f56406896d7aa7ca52d0cc0d272ac022b5d2796e7d6905db8a3636a`)
- `odf-kit-internal/spec/rust/1.95.0/LICENSE-MIT` (sha256
  `b71bd43a069ca0641a9ecfe585ca7b3c53b5cc1608f8b68321168698e28b5ea1`)

The rows quote no Typst or Rust code. Each row cites the file, the texts it is
under (`root`), the line range and the sha256 of exactly those lines; the
words of each row are odf-kit's own. The rows record what Typst v0.15.1 does
(T3), not a specification.

The Typst and Rust texts are **not copied into this directory**. They live in
the maintainer's internal source repository
(`odf-kit-internal/spec/typst/v0.15.1/` and `odf-kit-internal/spec/rust/1.95.0/`,
each with its own provenance record). `tools/extract-typst-syntax.mjs` reads
them from there and stops if a file's sha256 differs from the value its
provenance record holds, so regenerating the files needs that repository
checked out beside this one. `node tools/extract-typst-syntax.mjs --check`
regenerates them in memory and fails if the files here differ.

## Trademarks

"OASIS", "OpenDocument", "Open Document Format" and "ODF" are trademarks of
OASIS. The name _odf-kit_ refers to the format descriptively, as other ODF
tooling does. It does not denote an OASIS output.

## Scope and version

- These files stay in the repository and are not published in the npm
  package (provenance charter, DP4).
- odf-kit's ODF target was ruled **ODF 1.4** on 2026-09-16. The ODF 1.3
  files once kept here (the 1.3 schema and Part 3 prose, the 1.3 length
  tables and `citations/p1`–`p5`) were retired by odf-1.4 Unit C, together
  with the two 1.3 extractor scripts in `tools/`:
  `tools/extract-odf-datatypes.mjs` wrote the length tables, and
  `tools/extract-prose-citations.mjs` wrote `citations/p1`, `p2`, `p4` and
  `p5`. Neither script wrote `citations/p3-space-before.txt`. All of them
  remain in git history: the files here were added at `0059f7c`, the two
  scripts at `c93c9cd`.
- The ODF 1.4 schemas are **not copied into this directory**. The verbatim
  1.4 files live in the maintainer's internal source repository
  (`odf-kit-internal/spec/odf-1.4/`, with its own provenance record).
  `tools/extract-odf-grammar.mjs` reads the three schemas from
  `../odf-kit-internal/spec/odf-1.4/schemas/` and stops if a file's sha256
  differs from the value recorded in the script. Each generated file's
  `_generated` header records the path and sha256 it matched. Regenerating
  the 1.4 files therefore needs that repository checked out beside this one.

## Annotations

Notes about any file in this directory go here.

- _(none yet)_
