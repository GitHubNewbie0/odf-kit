/**
 * Parent-style cycles and long chains in the ODT style registry.
 *
 * ODF 1.4 Part 3 §16.2 determines a property nearest style first, "up parent
 * styles until either the formatting property has been found or a style is
 * found with no parent style"; §19.510 says the parent "cannot be an
 * automatic style and shall exist", and with no parent "the default style
 * which has the same style:family attribute value as the current style is
 * used". Neither section says what a cycle of `style:parent-style-name`
 * references resolves to. The rule tested here is our decision, DS4-10: in
 * each cycle the member defined last resolves with no parent, and every
 * other member keeps the parent it names. A cycle is recorded inside the
 * registry, one line per cycle, in DS4-13's words (DS4-12, DS4-13).
 *
 * Every case that can form a cycle runs first in a child process on the built
 * dist/, then in-process (tests/hostile-case.ts; DS4-19, DS4-23).
 *
 * Markers: each style sets one attribute that no other style sets, so the
 * markers a resolved style holds name the styles it inherits from. The
 * family's default style sets one too ("default").
 */

import { describe, expect, test } from "@jest/globals";
import { readdirSync, readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import * as registryModule from "../../src/odt/read/registry.js";
import * as xmlModule from "../../src/core/xml-read/index.js";
import { buildRegistry, resolve } from "../../src/odt/read/registry.js";
import { parseXml } from "../../src/core/xml-read/index.js";
import { excerpt } from "../../src/core/index.js";
import { HOSTILE_TIMEOUT_MS, runHostile } from "../hostile-case.js";

// ============================================================
// Inputs
// ============================================================

type Bag = "textProps" | "paragraphProps" | "cellProps" | "graphicProps";

/** The six families `resolve()` serves, the property element each test style uses, and its bag. */
const FAMILIES: readonly (readonly [family: string, propsTag: string, bag: Bag])[] = [
  ["paragraph", "style:paragraph-properties", "paragraphProps"],
  ["text", "style:text-properties", "textProps"],
  ["table-cell", "style:table-cell-properties", "cellProps"],
  ["table-row", "style:table-row-properties", "cellProps"],
  ["table-column", "style:table-column-properties", "cellProps"],
  ["graphic", "style:graphic-properties", "graphicProps"],
];
const PARAGRAPH = FAMILIES[0];

/** A test style: its name, its parent (`null` for none), and its own attributes. */
interface Spec {
  name: string;
  parent: string | null;
  attrs: Record<string, string>;
  family?: readonly [string, string, Bag];
}

const markKey = (id: string) => `odfkit:mark-${id}`;

/** A style whose one own attribute is its marker. */
const marked = (name: string, parent: string | null, id = name): Spec => ({
  name,
  parent,
  attrs: { [markKey(id)]: id },
});

const attrText = (attrs: Record<string, string>) =>
  Object.entries(attrs)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join("");

function styleXml(s: Spec, fam: readonly [string, string, Bag]): string {
  const [family, tag] = s.family ?? fam;
  const parent = s.parent === null ? "" : ` style:parent-style-name="${s.parent}"`;
  const props = Object.keys(s.attrs).length > 0 ? `<${tag}${attrText(s.attrs)}/>` : "";
  return `<style:style style:name="${s.name}" style:family="${family}"${parent}>${props}</style:style>`;
}

/**
 * styles.xml: the family's default style (marker "default"), then the common
 * styles in the order given, which is their definition order (DS4-10).
 */
function stylesXml(
  fam: readonly [string, string, Bag],
  common: Spec[],
  defaultAttrs?: Record<string, string>,
): string {
  const [family, tag] = fam;
  const dflt = defaultAttrs ?? { [markKey("default")]: "default" };
  return (
    "<office:document-styles><office:styles>" +
    `<style:default-style style:family="${family}"><${tag}${attrText(dflt)}/></style:default-style>` +
    common.map((s) => styleXml(s, fam)).join("") +
    "</office:styles></office:document-styles>"
  );
}

/** content.xml with the given automatic styles. */
function contentXml(fam: readonly [string, string, Bag], automatic: Spec[] = []): string {
  return (
    "<office:document-content><office:automatic-styles>" +
    automatic.map((s) => styleXml(s, fam)).join("") +
    "</office:automatic-styles></office:document-content>"
  );
}

/** [marker id, bag, key, value] for each id, in the order given. */
const markers = (bag: Bag, ids: string[]): [string, Bag, string, string][] =>
  ids.map((id) => [id, bag, markKey(id), id]);

// ============================================================
// The probe: build a registry, resolve in the order given
// ============================================================

/**
 * Per case: for each [family, name] in `order`, the ids of the markers the
 * resolved style holds; for each [family, name, bag, key] in `values`,
 * [has, get]; and the registry's record (`notes`) unless `notes` is false.
 */
const REGISTRY_PROBE = String.raw`async ({ registry, xml }, input) =>
  input.cases.map((c) => {
    const reg = registry.buildRegistry(
      xml.parseXml(c.content ?? "<office:document-content></office:document-content>"),
      c.styles === undefined ? undefined : xml.parseXml(c.styles),
    );
    const holds = c.order.map(([family, name]) => {
      const r = registry.resolve(reg, family, name);
      return [name, c.markers.filter(([, bag, key, value]) => r[bag].get(key) === value).map(([id]) => id)];
    });
    const values = (c.values ?? []).map(([family, name, bag, key]) => {
      const r = registry.resolve(reg, family, name);
      return [r[bag].has(key), r[bag].get(key) ?? null];
    });
    return c.notes === false ? { holds, values } : { holds, values, notes: reg.notes ?? null };
  })`;

const MODULES = {
  registry: ["odt/read/registry", registryModule],
  xml: ["core/xml-read/index", xmlModule],
} as const;

interface Case {
  styles?: string;
  content?: string;
  order: [string, string][];
  markers: [string, Bag, string, string][];
  values?: [string, string, Bag, string][];
  notes?: false;
}

interface Observed {
  holds: [string, string[]][];
  values: [boolean, string | null][];
  notes?: string[];
}

const hostile = (name: string, cases: Case[], expected: Observed[]) =>
  runHostile({ name, probe: REGISTRY_PROBE, modules: MODULES, input: { cases }, expected });

// ============================================================
// The record's words (DS4-13)
// ============================================================

/** DS4-13: a style that names itself. */
const selfNote = (family: string, name: string) =>
  `${family} style "${excerpt(name)}": style:parent-style-name names the style itself — resolved with no parent`;

/** DS4-13 with DS4-R7: a cycle of n > 1, naming the member cut and the parent it names. */
const cycleNote = (family: string, cut: string, parent: string, n: number) =>
  `${family} style "${excerpt(cut)}": style:parent-style-name "${excerpt(parent)}" closes a cycle of ${n} styles, ` +
  `and this style is defined last of them — not followed; ` +
  (n === 2 ? "the other 1 keeps its parent" : `the other ${n - 1} keep their parents`);

// ============================================================
// Shapes and controls, every family
// ============================================================

describe.each(FAMILIES)("resolve() — parent cycles, %s family (DS4-10)", (family, tag, bag) => {
  const fam = [family, tag, bag] as const;
  const shape = (common: Spec[], order: string[], ids: string[]): Case => ({
    styles: stylesXml(fam, common),
    order: order.map((n) => [family, n]),
    markers: markers(bag, [...ids, "default"]),
  });

  test(
    "R-1 a style that names itself resolves with no parent: its own properties over the default (DS4-10; ODF 1.4 Part 3 §19.510); one record (DS4-13)",
    () =>
      hostile(
        `R-1 ${family}`,
        [shape([marked("A", "A")], ["A"], ["A"])],
        [{ holds: [["A", ["A", "default"]]], values: [], notes: [selfNote(family, "A")] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-2 a cycle of two: the member defined last loses its parent, the other keeps it (DS4-10)",
    () =>
      hostile(
        `R-2 ${family}`,
        [
          shape([marked("A", "B"), marked("B", "A")], ["A", "B"], ["A", "B"]),
          shape([marked("B", "A"), marked("A", "B")], ["A", "B"], ["A", "B"]),
        ],
        [
          {
            holds: [
              ["A", ["A", "B", "default"]],
              ["B", ["B", "default"]],
            ],
            values: [],
            notes: [cycleNote(family, "B", "A", 2)],
          },
          {
            holds: [
              ["A", ["A", "default"]],
              ["B", ["A", "B", "default"]],
            ],
            values: [],
            notes: [cycleNote(family, "A", "B", 2)],
          },
        ],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-3 a cycle of four defined A, B, C, D: D loses its parent and the cycle keeps 3 links (DS4-10); one record (DS4-13)",
    () =>
      hostile(
        `R-3 ${family}`,
        [
          shape(
            [marked("A", "B"), marked("B", "C"), marked("C", "D"), marked("D", "A")],
            ["A", "B", "C", "D"],
            ["A", "B", "C", "D"],
          ),
        ],
        [
          {
            holds: [
              ["A", ["A", "B", "C", "D", "default"]],
              ["B", ["B", "C", "D", "default"]],
              ["C", ["C", "D", "default"]],
              ["D", ["D", "default"]],
            ],
            values: [],
            notes: [cycleNote(family, "D", "A", 4)],
          },
        ],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  const leadIn = [marked("A", "B"), marked("B", "C"), marked("C", "D"), marked("D", "C")];
  const leadInHolds: [string, string[]][] = [
    ["A", ["A", "B", "C", "D", "default"]],
    ["B", ["B", "C", "D", "default"]],
    ["C", ["C", "D", "default"]],
    ["D", ["D", "default"]],
  ];

  test(
    "R-4 a lead-in A→B→C↔D: the styles before the cycle keep their parents; D, defined last of C and D, loses its own (DS4-10)",
    () =>
      hostile(
        `R-4 ${family}`,
        [shape(leadIn, ["A", "B", "C", "D"], ["A", "B", "C", "D"])],
        [{ holds: leadInHolds, values: [], notes: [cycleNote(family, "D", "C", 2)] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-5 control A→B→C with no cycle: nearest style first, then parents, then the default (ODF 1.4 Part 3 §16.2, §19.510); no record (DS4-13)",
    () => {
      // A sets no shared value, so A takes B's: the nearest style that has it (§16.2).
      const shared = "odfkit:shared";
      const common: Spec[] = [
        marked("A", "B"),
        { ...marked("B", "C"), attrs: { [markKey("B")]: "B", [shared]: "B" } },
        { ...marked("C", null), attrs: { [markKey("C")]: "C", [shared]: "C" } },
      ];
      const c = shape(common, ["A", "B", "C"], ["A", "B", "C"]);
      c.values = ["A", "B", "C"].map((n) => [family, n, bag, shared]);
      return hostile(
        `R-5 ${family}`,
        [c],
        [
          {
            holds: [
              ["A", ["A", "B", "C", "default"]],
              ["B", ["B", "C", "default"]],
              ["C", ["C", "default"]],
            ],
            values: [
              [true, "B"],
              [true, "B"],
              [true, "C"],
            ],
            notes: [],
          },
        ],
      );
    },
    HOSTILE_TIMEOUT_MS,
  );

  /** The 24 orders of four names. */
  const orders = (names: string[]): string[][] =>
    names.length <= 1
      ? [names]
      : names.flatMap((n, i) =>
          orders([...names.slice(0, i), ...names.slice(i + 1)]).map((rest) => [n, ...rest]),
        );

  test(
    "R-6 the order styles are resolved in does not change the result, and the definition order does (DS4-10)",
    () => {
      // Defined D, C, A, B: C is defined after D, so C loses its parent (DS4-10).
      const leadInDcab = [marked("D", "C"), marked("C", "D"), marked("A", "B"), marked("B", "C")];
      const dcabHolds: Record<string, string[]> = {
        A: ["A", "B", "C", "default"],
        B: ["B", "C", "default"],
        C: ["C", "default"],
        D: ["C", "D", "default"],
      };
      const abcd = Object.fromEntries(leadInHolds);
      const all = orders(["A", "B", "C", "D"]);
      const cases = [
        ...all.map((o) => shape(leadIn, o, ["A", "B", "C", "D"])),
        ...all.map((o) => shape(leadInDcab, o, ["A", "B", "C", "D"])),
      ];
      const expected: Observed[] = [
        ...all.map((o) => ({
          holds: o.map((n): [string, string[]] => [n, abcd[n]]),
          values: [],
          notes: [cycleNote(family, "D", "C", 2)],
        })),
        ...all.map((o) => ({
          holds: o.map((n): [string, string[]] => [n, dcabHolds[n]]),
          values: [],
          notes: [cycleNote(family, "C", "D", 2)],
        })),
      ];
      return hostile(`R-6 ${family}`, cases, expected);
    },
    HOSTILE_TIMEOUT_MS,
  );
});

// ============================================================
// Other shapes, paragraph family
// ============================================================

describe("resolve() — other shapes, paragraph family", () => {
  const [family, , bag] = PARAGRAPH;

  test(
    "R-7 an automatic style into a common cycle: the automatic style keeps its parent; C, defined after B, loses its own (DS4-10; ODF 1.4 Part 3 §19.510)",
    () =>
      hostile(
        "R-7",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("B", "C"), marked("C", "B")]),
            content: contentXml(PARAGRAPH, [marked("A", "B")]),
            order: [
              [family, "A"],
              [family, "B"],
              [family, "C"],
            ],
            markers: markers(bag, ["A", "B", "C", "default"]),
          },
        ],
        [
          {
            holds: [
              ["A", ["A", "B", "C", "default"]],
              ["B", ["B", "C", "default"]],
              ["C", ["C", "default"]],
            ],
            values: [],
            notes: [cycleNote(family, "C", "B", 2)],
          },
        ],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-8 an automatic A whose parent is the common A: both apply, no cycle (ODF 1.4 Part 3 §19.502.2: the bar on one name is per container; §19.510: the parent is a common style); no record",
    () =>
      hostile(
        "R-8",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("A", null)]),
            content: contentXml(PARAGRAPH, [marked("A", "A", "auto-A")]),
            order: [[family, "A"]],
            markers: markers(bag, ["auto-A", "A", "default"]),
          },
        ],
        [{ holds: [["A", ["auto-A", "A", "default"]]], values: [], notes: [] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-9 automatic styles naming each other: a parent is never an automatic style, so neither is followed (ODF 1.4 Part 3 §19.510; DS4-8); no record (DS4-13)",
    () =>
      hostile(
        "R-9",
        [
          {
            styles: stylesXml(PARAGRAPH, []),
            content: contentXml(PARAGRAPH, [marked("P1", "P2"), marked("P2", "P1")]),
            order: [
              [family, "P1"],
              [family, "P2"],
            ],
            markers: markers(bag, ["P1", "P2", "default"]),
          },
        ],
        [
          {
            holds: [
              ["P1", ["P1", "default"]],
              ["P2", ["P2", "default"]],
            ],
            values: [],
            notes: [],
          },
        ],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-10 a parent that names no style: the walk stops there, unchanged (DS4-8); no record (DS4-13)",
    () =>
      hostile(
        "R-10",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("A", "Nope")]),
            order: [[family, "A"]],
            markers: markers(bag, ["A", "default"]),
          },
        ],
        [{ holds: [["A", ["A", "default"]]], values: [], notes: [] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-11 a parent of another family is not followed: style:name with style:family identifies a style (ODF 1.4 Part 3 §19.502.2; DS4-8, DS4-R4); no record (DS4-13)",
    () => {
      const textT: Spec = { ...marked("T", null), family: FAMILIES[1] };
      return hostile(
        "R-11",
        [
          {
            styles: stylesXml(PARAGRAPH, [{ name: "A", parent: "T", attrs: {} }, textT]),
            order: [[family, "A"]],
            markers: [["T", "textProps", markKey("T"), "T"], ...markers(bag, ["default"])],
          },
        ],
        [{ holds: [["A", ["default"]]], values: [], notes: [] }],
      );
    },
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-12 an empty style:parent-style-name names no parent (ODF 1.4 Part 3 §18.3.33: a styleNameRef may be empty; DS4-5); no record",
    () =>
      hostile(
        "R-12",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("A", "")]),
            order: [[family, "A"]],
            markers: markers(bag, ["A", "default"]),
          },
        ],
        [{ holds: [["A", ["A", "default"]]], values: [], notes: [] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-13 a name defined twice, the second naming itself: the later definition is used, as today (DS4-8), and resolves with no parent (DS4-10); one record (DS4-13)",
    () =>
      hostile(
        "R-13",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("A", null, "A1"), marked("A", "A", "A2")]),
            order: [[family, "A"]],
            markers: markers(bag, ["A1", "A2", "default"]),
          },
        ],
        [{ holds: [["A", ["A2", "default"]]], values: [], notes: [selfNote(family, "A")] }],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-14 a lead-in resolved after a cycle member gives the same results: C, then B, then A (DS4-10)",
    () =>
      hostile(
        "R-14",
        [
          {
            styles: stylesXml(PARAGRAPH, [marked("A", "B"), marked("B", "C"), marked("C", "B")]),
            order: [
              [family, "C"],
              [family, "B"],
              [family, "A"],
            ],
            markers: markers(bag, ["A", "B", "C", "default"]),
          },
        ],
        [
          {
            holds: [
              ["C", ["C", "default"]],
              ["B", ["B", "C", "default"]],
              ["A", ["A", "B", "C", "default"]],
            ],
            values: [],
            notes: [cycleNote(family, "C", "B", 2)],
          },
        ],
      ),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "R-15 the record's words, exactly (DS4-13, DS4-R7, DS4-R8); document text through core's excerpt(), 64 characters and … (DS4-13; MR-4)",
    () => {
      const long1 = "L".repeat(70);
      const long2 = "M".repeat(70);
      // [the common styles in definition order, the style resolved, the one record expected]
      const rows: [Spec[], string, string][] = [
        [
          [marked("A", "A")],
          "A",
          'paragraph style "A": style:parent-style-name names the style itself — resolved with no parent',
        ],
        [
          [marked("A", "B"), marked("B", "C"), marked("C", "D"), marked("D", "A")],
          "A",
          'paragraph style "D": style:parent-style-name "A" closes a cycle of 4 styles, and this style is defined last of them — not followed; the other 3 keep their parents',
        ],
        [
          [marked("A", null, "A1"), marked("A", "A", "A2")],
          "A",
          'paragraph style "A": style:parent-style-name names the style itself — resolved with no parent',
        ],
        [
          [marked("A", "B"), marked("B", "A")],
          "A",
          'paragraph style "B": style:parent-style-name "A" closes a cycle of 2 styles, and this style is defined last of them — not followed; the other 1 keeps its parent',
        ],
        [
          [marked(long1, long1)],
          long1,
          `paragraph style "${"L".repeat(64)}…": style:parent-style-name names the style itself — resolved with no parent`,
        ],
        [
          [marked(long1, long2), marked(long2, long1)],
          long1,
          `paragraph style "${"M".repeat(64)}…": style:parent-style-name "${"L".repeat(64)}…" closes a cycle of 2 styles, and this style is defined last of them — not followed; the other 1 keeps its parent`,
        ],
      ];
      return hostile(
        "R-15",
        rows.map(([common, name]) => ({
          styles: stylesXml(PARAGRAPH, common),
          order: [[family, name]],
          markers: [],
        })),
        rows.map(([, name, note]) => ({ holds: [[name, []]], values: [], notes: [note] })),
      );
    },
    HOSTILE_TIMEOUT_MS,
  );
});

// ============================================================
// Line height across the per-property lookup
// ============================================================

describe("resolve() — the line-height attributes are one setting (T4: D106-1)", () => {
  const lineHeight = (styles: string, name: string) => {
    const p = resolve(
      buildRegistry(parseXml(contentXml(PARAGRAPH)), parseXml(styles)),
      "paragraph",
      name,
    ).paragraphProps;
    return {
      lineHeight: p.get("fo:line-height"),
      atLeast: p.get("style:line-height-at-least"),
      spacing: p.get("style:line-spacing"),
    };
  };

  test("R-16 the nearest style that sets any of the three supplies all three: a child's style:line-spacing hides the parent's fo:line-height (D106-1)", () => {
    const styles = stylesXml(
      PARAGRAPH,
      [
        { name: "Parent", parent: null, attrs: { "fo:line-height": "200%" } },
        { name: "Child", parent: "Parent", attrs: { "style:line-spacing": "0.5cm" } },
      ],
      {},
    );
    expect(lineHeight(styles, "Child")).toEqual({
      lineHeight: undefined,
      atLeast: undefined,
      spacing: "0.5cm",
    });
    expect(lineHeight(styles, "Parent")).toEqual({
      lineHeight: "200%",
      atLeast: undefined,
      spacing: undefined,
    });
  });

  test("R-17 with no style in the chain setting any, the default style supplies them (D106-1; ODF 1.4 Part 3 §16.4)", () => {
    const styles = stylesXml(
      PARAGRAPH,
      [
        { name: "A", parent: "B", attrs: { "fo:text-align": "end" } },
        { name: "B", parent: null, attrs: { "fo:margin-left": "1cm" } },
      ],
      { "fo:line-height": "150%" },
    );
    for (const name of ["A", "B"]) {
      expect(lineHeight(styles, name)).toEqual({
        lineHeight: "150%",
        atLeast: undefined,
        spacing: undefined,
      });
    }
  });

  test(
    "R-18 in a cycle A↔B defined A, B, B keeps its own setting and A takes it through the link it keeps (D106-1, DS4-10)",
    () => {
      const keys = ["fo:line-height", "style:line-height-at-least", "style:line-spacing"];
      return hostile(
        "R-18",
        [
          {
            styles: stylesXml(
              PARAGRAPH,
              [
                { name: "A", parent: "B", attrs: {} },
                { name: "B", parent: "A", attrs: { "style:line-height-at-least": "1cm" } },
              ],
              { "fo:line-height": "200%" },
            ),
            order: [],
            markers: [],
            values: ["A", "B"].flatMap((n) =>
              keys.map((k): [string, string, Bag, string] => ["paragraph", n, "paragraphProps", k]),
            ),
          },
        ],
        [
          {
            holds: [],
            values: [
              [false, null],
              [true, "1cm"],
              [false, null],
              [false, null],
              [true, "1cm"],
              [false, null],
            ],
            notes: [cycleNote("paragraph", "B", "A", 2)],
          },
        ],
      );
    },
    HOSTILE_TIMEOUT_MS,
  );
});

// ============================================================
// Cost (DS4-4, DS4-14, DS4-15, DS4-17)
// ============================================================

/**
 * The keys the reader asks of a resolved style: `src/odt/read/parser.ts`
 * (`extractSpanStyle`, `extractParagraphStyle`, `expandBorder`,
 * `buildCellStyle`, the span's `text:display`, the frame's `style:wrap`) and
 * `resolveFontFamily` in `src/odt/read/registry.ts`. 32 keys (DS4-17: "asked
 * the parser's keys").
 */
const PARSER_KEYS: [Bag, string][] = [
  ...(
    [
      "fo:color",
      "fo:font-size",
      "fo:background-color",
      "fo:text-transform",
      "fo:font-variant",
      "fo:text-shadow",
      "fo:letter-spacing",
      "text:display",
      "fo:font-family",
      "style:font-name",
    ] as const
  ).map((k): [Bag, string] => ["textProps", k]),
  ...(
    [
      "fo:text-align",
      "fo:margin-left",
      "fo:margin-right",
      "fo:margin-top",
      "fo:space-before",
      "fo:margin-bottom",
      "fo:space-after",
      "fo:padding-left",
      "fo:padding-right",
      "fo:line-height",
      "style:line-height-at-least",
      "style:line-spacing",
      "style:writing-mode",
    ] as const
  ).map((k): [Bag, string] => ["paragraphProps", k]),
  ...(
    [
      "fo:border",
      "fo:border-top",
      "fo:border-bottom",
      "fo:border-left",
      "fo:border-right",
      "fo:background-color",
      "style:vertical-align",
      "style:column-width",
    ] as const
  ).map((k): [Bag, string] => ["cellProps", k]),
  ["graphicProps", "style:wrap"],
];

/**
 * Counts `Map.prototype.get`, `has` and `set` calls while every style of a
 * chain of n, then of 2n, is resolved and asked each key (`has`, then
 * `get`). The chain: each style names the next as its parent, from the
 * first to the last of the n, each setting `fo:color`; "distinct" also gives
 * each style an attribute no other sets; "ring" makes the last style name
 * the first. Returns whether each count at 2n is below 3 times the count
 * at n, and the number of records at n and at 2n (DS4-17).
 */
const COST_PROBE = String.raw`async ({ registry }, input) => {
  const el = (tag, attrs = {}, children = []) => ({ type: "element", tag, attrs, children });
  const measure = (n) => {
    const styles = [];
    for (let i = 0; i < n; i++) {
      const parent = input.shape === "ring" ? "S" + ((i + 1) % n) : i + 1 < n ? "S" + (i + 1) : undefined;
      const textAttrs = { "fo:color": "#" + (i % 16777216).toString(16).padStart(6, "0") };
      if (input.shape === "distinct") textAttrs["loext:k" + i] = "1";
      const attrs = { "style:name": "S" + i, "style:family": "paragraph" };
      if (parent) attrs["style:parent-style-name"] = parent;
      styles.push(el("style:style", attrs, [el("style:text-properties", textAttrs)]));
    }
    const reg = registry.buildRegistry(el("office:document-content", {}, [el("office:styles", {}, styles)]));
    const real = { get: Map.prototype.get, has: Map.prototype.has, set: Map.prototype.set };
    const count = { get: 0, has: 0, set: 0 };
    for (const m of ["get", "has", "set"]) {
      Map.prototype[m] = function (...args) {
        count[m]++;
        return real[m].apply(this, args);
      };
    }
    try {
      for (let i = 0; i < n; i++) {
        const r = registry.resolve(reg, "paragraph", "S" + i);
        for (const [bag, key] of input.keys) {
          r[bag].has(key);
          r[bag].get(key);
        }
      }
    } finally {
      for (const m of ["get", "has", "set"]) Map.prototype[m] = real[m];
    }
    return { count, records: reg.notes ? reg.notes.length : null };
  };
  const a = measure(input.n);
  const b = measure(2 * input.n);
  const total = (c) => c.get + c.has + c.set;
  return {
    below3: {
      get: b.count.get < 3 * a.count.get,
      has: b.count.has < 3 * a.count.has,
      set: b.count.set < 3 * a.count.set,
      total: total(b.count) < 3 * total(a.count),
    },
    records: [a.records, b.records],
  };
}`;

describe("resolve() — cost in proportion to the chain's length (DS4-4, DS4-14, DS4-15)", () => {
  const cost = (name: string, shape: string, records: number) =>
    runHostile({
      name,
      probe: COST_PROBE,
      modules: { registry: MODULES.registry },
      // DS4-17: chains of 10,000 and 20,000 (part of the ruled test: n and 2n).
      input: { shape, n: 10_000, keys: PARSER_KEYS },
      expected: {
        below3: { get: true, has: true, set: true, total: true },
        records: [records, records],
      },
    });

  test(
    "COST-1 a chain whose styles share one key: map reads and writes at 2n are below 3 times those at n (DS4-17; DS4-4)",
    () => cost("COST-1", "chain", 0),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "COST-2 a chain whose styles each set an attribute no other sets: the same ratio, under a 512 MB heap (DS4-17; DS4-14)",
    () => cost("COST-2", "distinct", 0),
    HOSTILE_TIMEOUT_MS,
  );

  test(
    "COST-3 a ring: the same ratio, and one record at each size (DS4-17; DS4-10, DS4-13)",
    () => cost("COST-3", "ring", 1),
    HOSTILE_TIMEOUT_MS,
  );
});

// ============================================================
// The fixture pairs (DS4-22)
// ============================================================

const FIXTURES = new URL("./fixtures/", import.meta.url);

const attrsOf = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

const BAG_OF: Record<string, Bag> = {
  "style:paragraph-properties": "paragraphProps",
  "style:text-properties": "textProps",
  "style:graphic-properties": "graphicProps",
};

describe("resolve() — LibreOffice's outputs of the cyclic fixtures (DS4-22; T3: LibreOffice Writer 26.8.3.1)", () => {
  const inputs = readdirSync(FIXTURES)
    .filter((f) => /^parent-cycle-.*\.odt$/.test(f))
    .sort();

  test("the 15 pairs are present: rings and lead-ins, paragraph, text and graphic (DS4-22)", () => {
    expect(inputs).toHaveLength(15);
  });

  test.each(inputs)(
    "%s: the styles odf-kit inherits from are those LibreOffice's output links to (DS4-22)",
    (file) => {
      const zip = unzipSync(readFileSync(new URL(file, FIXTURES)));
      const styles = strFromU8(zip["styles.xml"]);
      const content = strFromU8(zip["content.xml"]);
      const output = readFileSync(
        new URL(file.replace(/\.odt$/, "-libreoffice.fodt"), FIXTURES),
        "utf8",
      );

      // The input's common styles, in definition order, each with its one marker attribute.
      const defined = [
        ...styles.matchAll(/<style:style\b([^>]*)>\s*<(style:[\w-]+-properties)\b([^>]*?)\/>/g),
      ].map((m) => {
        const own = attrsOf(m[1]);
        const [key, value] = Object.entries(attrsOf(m[3]))[0];
        return {
          name: own["style:name"],
          family: own["style:family"],
          bag: BAG_OF[m[2]],
          key,
          value,
        };
      });
      expect(defined).toHaveLength(4);
      const family = defined[0].family;
      const names = new Set(defined.map((d) => d.name));

      // The parent links LibreOffice wrote, among the input's styles of that family.
      const links = new Map<string, string>();
      for (const m of output.matchAll(/<style:style\b([^>]*?)\/?>/g)) {
        const a = attrsOf(m[1]);
        if (
          a["style:family"] === family &&
          names.has(a["style:name"]) &&
          a["style:parent-style-name"]
        ) {
          links.set(a["style:name"], a["style:parent-style-name"]);
        }
      }
      const linkedFrom = (name: string): Set<string> => {
        const seen = new Set<string>();
        for (
          let n: string | undefined = name;
          n !== undefined && names.has(n) && !seen.has(n);
          n = links.get(n)
        ) {
          seen.add(n);
        }
        return seen;
      };

      return hostile(
        `pair ${file}`,
        [
          {
            styles,
            content,
            order: defined.map((d) => [family, d.name]),
            markers: defined.map((d) => [d.name, d.bag, d.key, d.value]),
            notes: false,
          },
        ],
        [
          {
            holds: defined.map((d): [string, string[]] => {
              const chain = linkedFrom(d.name);
              return [d.name, defined.filter((x) => chain.has(x.name)).map((x) => x.name)];
            }),
            values: [],
          },
        ],
      );
    },
    HOSTILE_TIMEOUT_MS,
  );
});
