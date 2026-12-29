/**
 * Property test: the ODT style registry against an oracle (P-1).
 *
 * The oracle is written here from the texts, not from the code:
 *  - ODF 1.4 Part 3 §16.2: a property comes from the style an element names,
 *    else from its parent, "up parent styles until either the formatting
 *    property has been found or a style is found with no parent style".
 *  - §19.510: the parent is a common style ("cannot be an automatic style
 *    and shall exist"); with none, the family's default style is used.
 *  - DS4-10: in each cycle of parent references the member defined last has
 *    no parent; every other member keeps the one it names.
 *  - D106-1: `fo:line-height`, `style:line-height-at-least` and
 *    `style:line-spacing` are one setting; the nearest style that sets any of
 *    them supplies all three.
 *  - A name is looked up among automatic styles first, then common ones, as
 *    the registry does today (DS4-5 leaves that order unchanged).
 *
 * The oracle finds every cycle first and cuts it, then walks a chain that has
 * none; the registry finds a cycle on its walk. Generated registries hold
 * default, common and automatic styles in three families, parents that are
 * missing, empty, automatic, of another family, cycles and lead-ins, and are
 * asked every key in a random order of styles and keys. The case runs in a
 * child on dist/ first, because it generates cycles (DS4-19).
 */

import { test } from "@jest/globals";
import fc from "fast-check";
import * as registryModule from "../../src/odt/read/registry.js";
import * as xmlModule from "../../src/odt/read/xml-parser.js";
import { HOSTILE_TIMEOUT_MS, runHostile } from "../hostile-case.js";

// ─── Seed ──────────────────────────────────────────────────────────────
//
// T4: DS1-22 — the gate runs a pinned seed, so a failure reproduces on every
// run; an environment variable overrides it for soak runs.
// ODF_KIT_PROPERTY_SEED unset: the pinned seed below. Set to an integer: that
// seed. Set to "random": a fresh seed each run, printed so a failing soak run
// can be replayed. The pinned value is the date of the ruling (DS4-14), as
// DS1-22's is; any fixed integer serves.
const PINNED_SEED = 20261228;
const seedSetting = process.env.ODF_KIT_PROPERTY_SEED;
const seed =
  seedSetting === undefined || seedSetting === ""
    ? PINNED_SEED
    : seedSetting === "random"
      ? Math.floor(Math.random() * 2 ** 31) // any non-negative 31-bit integer
      : Number.parseInt(seedSetting, 10);
if (!Number.isSafeInteger(seed)) {
  throw new Error(
    `ODF_KIT_PROPERTY_SEED must be an integer or "random", got ${JSON.stringify(seedSetting)}`,
  );
}
if (seedSetting !== undefined && seedSetting !== "") console.log(`registry property seed: ${seed}`);
fc.configureGlobal({ seed });

// ─── The generated model ───────────────────────────────────────────────

type Bag = "textProps" | "paragraphProps" | "graphicProps";

const TAGS: Record<Bag, string> = {
  textProps: "style:text-properties",
  paragraphProps: "style:paragraph-properties",
  graphicProps: "style:graphic-properties",
};

const KEYS: Record<Bag, string[]> = {
  textProps: ["fo:color", "fo:font-size"],
  paragraphProps: [
    "fo:text-align",
    "fo:line-height",
    "style:line-height-at-least",
    "style:line-spacing",
  ],
  graphicProps: ["style:wrap"],
};
const ALL_KEYS: [Bag, string][] = (Object.keys(KEYS) as Bag[]).flatMap((b) =>
  KEYS[b].map((k): [Bag, string] => [b, k]),
);

/** T4: D106-1. */
const LINE_HEIGHT = new Set(["fo:line-height", "style:line-height-at-least", "style:line-spacing"]);

const FAMILIES = ["paragraph", "text", "graphic"] as const;
const AUTO_NAMES = ["A0", "A1", "N0", "N1"];

type Props = Partial<Record<Bag, Record<string, string>>>;
interface GStyle {
  name: string;
  /** `null`: no attribute. Otherwise the attribute's value. */
  parent: string | null;
  props: Props;
}
interface GFamily {
  default: Props | null;
  /** Common styles in definition order (DS4-10). */
  named: GStyle[];
  automatic: GStyle[];
}
interface GCase {
  families: Record<(typeof FAMILIES)[number], GFamily>;
  shuffleSeed: number;
}

// T4: DS4-24 — the generator sizes stand as ruled: up to 6 common styles, four
// automatic names, key counts of 2, 3 and 1, and parent weights 2:1:1:6:1. No
// authority fixes them.
const value = fc.constantFrom("v0", "v1", "v2");
const propsArb: fc.Arbitrary<Props> = fc.record({
  textProps: fc.dictionary(fc.constantFrom(...KEYS.textProps), value, { maxKeys: 2 }),
  paragraphProps: fc.dictionary(fc.constantFrom(...KEYS.paragraphProps), value, { maxKeys: 3 }),
  graphicProps: fc.dictionary(fc.constantFrom(...KEYS.graphicProps), value, { maxKeys: 1 }),
});

/** No parent, an empty one, a missing one, a common name (which may form a cycle), or an automatic name. */
const parentArb: fc.Arbitrary<string | null> = fc.oneof(
  { arbitrary: fc.constant(null), weight: 2 },
  { arbitrary: fc.constant(""), weight: 1 },
  { arbitrary: fc.constant("Nope"), weight: 1 },
  { arbitrary: fc.nat(5).map((i) => `N${i}`), weight: 6 },
  { arbitrary: fc.constantFrom("A0", "A1"), weight: 1 },
);

const styleArb = fc.record({ parent: parentArb, props: propsArb });

const familyArb: fc.Arbitrary<GFamily> = fc.record({
  default: fc.option(propsArb, { nil: null }),
  named: fc
    .array(styleArb, { maxLength: 6 })
    .map((list) => list.map((s, i) => ({ ...s, name: `N${i}` }))),
  automatic: fc
    .subarray(AUTO_NAMES)
    .chain((names) =>
      fc
        .array(styleArb, { minLength: names.length, maxLength: names.length })
        .map((list) => list.map((s, i) => ({ ...s, name: names[i] }))),
    ),
});

const caseArb: fc.Arbitrary<GCase> = fc.record({
  families: fc.record({ paragraph: familyArb, text: familyArb, graphic: familyArb }),
  shuffleSeed: fc.nat(),
});

// ─── The documents ─────────────────────────────────────────────────────

const propsXml = (p: Props) =>
  (Object.keys(TAGS) as Bag[])
    .filter((b) => Object.keys(p[b] ?? {}).length > 0)
    .map(
      (b) =>
        `<${TAGS[b]}${Object.entries(p[b] ?? {})
          .map(([k, v]) => ` ${k}="${v}"`)
          .join("")}/>`,
    )
    .join("");

const styleXml = (family: string, s: GStyle) =>
  `<style:style style:name="${s.name}" style:family="${family}"` +
  (s.parent === null ? "" : ` style:parent-style-name="${s.parent}"`) +
  `>${propsXml(s.props)}</style:style>`;

function documents(c: GCase): { styles: string; content: string } {
  let common = "";
  let automatic = "";
  for (const family of FAMILIES) {
    const f = c.families[family];
    if (f.default)
      common += `<style:default-style style:family="${family}">${propsXml(f.default)}</style:default-style>`;
    common += f.named.map((s) => styleXml(family, s)).join("");
    automatic += f.automatic.map((s) => styleXml(family, s)).join("");
  }
  return {
    styles: `<office:document-styles><office:styles>${common}</office:styles></office:document-styles>`,
    content: `<office:document-content><office:automatic-styles>${automatic}</office:automatic-styles></office:document-content>`,
  };
}

/** A deterministic shuffle from the case's own seed, so use order and key order vary per case. */
function shuffled<T>(items: T[], seedValue: number): T[] {
  let s = seedValue >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Query = [family: string, name: string, keys: [Bag, string][]];

function queries(c: GCase): Query[] {
  const all: [string, string][] = [];
  for (const family of FAMILIES) {
    const f = c.families[family];
    const names = new Set([
      ...f.named.map((s) => s.name),
      ...f.automatic.map((s) => s.name),
      "Missing",
    ]);
    for (const n of names) all.push([family, n]);
  }
  return shuffled(all, c.shuffleSeed).map(([family, name], i) => [
    family,
    name,
    shuffled(ALL_KEYS, c.shuffleSeed + i + 1),
  ]);
}

// ─── The oracle ────────────────────────────────────────────────────────

/** [has, get] for every query and key, from §16.2, §19.510, DS4-10 and D106-1. */
function oracle(c: GCase): [boolean, string | null][] {
  const out: [boolean, string | null][] = [];
  for (const [family, name, keys] of queries(c)) {
    const f = c.families[family as (typeof FAMILIES)[number]];
    const named = new Map(f.named.map((s, i) => [s.name, { s, i }]));
    const parentOf = (s: GStyle) => (s.parent ? named.get(s.parent)?.s : undefined); // §19.510: common styles only

    // DS4-10: every cycle among the common styles, cut at its member defined last.
    const cut = new Set<GStyle>();
    for (const { s } of named.values()) {
      const seen: GStyle[] = [];
      for (let n: GStyle | undefined = s; n; n = parentOf(n)) {
        const at = seen.indexOf(n);
        if (at >= 0) {
          const ring = seen.slice(at);
          cut.add(ring.reduce((a, b) => (named.get(b.name)!.i > named.get(a.name)!.i ? b : a)));
          break;
        }
        seen.push(n);
      }
    }

    const start = f.automatic.find((s) => s.name === name) ?? named.get(name)?.s;
    const chain: Props[] = [];
    for (let n: GStyle | undefined = start; n; n = cut.has(n) ? undefined : parentOf(n))
      chain.push(n.props);
    if (f.default) chain.push(f.default);

    for (const [bag, key] of keys) {
      let v: string | undefined;
      if (bag === "paragraphProps" && LINE_HEIGHT.has(key)) {
        // D106-1: the nearest style that sets any of the three supplies all three.
        const from = chain.find((p) =>
          Object.keys(p.paragraphProps ?? {}).some((k) => LINE_HEIGHT.has(k)),
        );
        v = from?.paragraphProps?.[key];
      } else {
        v = chain.find((p) => p[bag]?.[key] !== undefined)?.[bag]?.[key];
      }
      out.push([v !== undefined, v ?? null]);
    }
  }
  return out;
}

// ─── The test ──────────────────────────────────────────────────────────

const PROBE = String.raw`async ({ registry, xml }, input) =>
  input.cases.map((c) => {
    const reg = registry.buildRegistry(xml.parseXml(c.content), xml.parseXml(c.styles));
    const out = [];
    for (const [family, name, keys] of c.queries) {
      const r = registry.resolve(reg, family, name);
      for (const [bag, key] of keys) out.push([r[bag].has(key), r[bag].get(key) ?? null]);
    }
    return out;
  })`;

test(
  "P-1 every get and has equals the oracle's: §16.2 per property, the cycle rule of DS4-10 and D106-1's rule (ODF 1.4 Part 3 §16.2, §19.510)",
  () => {
    // 200 generated registries, each asked every key of every style. The run
    // count stands as ruled (T4: DS4-24).
    const generated = fc.sample(caseArb, { seed, numRuns: 200 });
    return runHostile({
      name: "P-1",
      probe: PROBE,
      modules: {
        registry: ["odt/read/registry", registryModule],
        xml: ["odt/read/xml-parser", xmlModule],
      },
      input: { cases: generated.map((c) => ({ ...documents(c), queries: queries(c) })) },
      expected: generated.map(oracle),
    });
  },
  HOSTILE_TIMEOUT_MS,
);
