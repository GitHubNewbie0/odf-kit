/**
 * Style registry for the odf-kit ODT reader (Tier 2 / Tier 3).
 *
 * ODF documents store visual formatting in named and automatic styles that
 * reference each other through inheritance chains. This module parses both
 * styles.xml and the automatic-styles section of content.xml into a single
 * registry, then resolves any style name to its fully-computed property set
 * by walking the inheritance chain and merging in definition order.
 *
 * Exported for unit testing and consumed by parser.ts during body parsing.
 *
 * Key design points:
 *  - A reference is looked up among automatic styles first, then named
 *    ones. The spec is silent on which of the two a name means when both
 *    exist: T2 §19.502.2 says only that the names "should" differ. Open
 *    question, outside this unit (T4: DS4-5).
 *  - A parent is looked up among named (common) styles only: T2 §19.510,
 *    "The parent style cannot be an automatic style and shall exist."
 *  - Default styles (style:default-style) provide the floor for any
 *    property not set by any style in the chain (T2 §16.2, §16.4).
 *  - Each style's resolved result is cached, so each style is walked and
 *    merged once, whatever order the body uses them in (T4: DS4-4, DS4-14).
 *  - A parent reference that closes a cycle is not followed for one style:
 *    the cycle's member defined last. Every other member keeps its parent.
 *    T2 §16.2 and §19.510 are silent on cycles. T4: DS4-10. T3: LibreOffice
 *    Writer 26.8.3.1 does the same, tests/reader/fixtures/parent-cycle-*.
 *  - Font family resolution follows the ODF priority order: fo:font-family
 *    wins; if absent, style:font-name is resolved through the font-face map.
 *
 * Tier 3 addition:
 *  - graphicProps bag: attributes from style:graphic-properties, used to
 *    resolve style:wrap and other frame layout properties for images.
 */

import { excerpt } from "../../core/index.js";
import type { XmlElementNode } from "../../core/xml-read/index.js";

// ============================================================
// Public types
// ============================================================

/**
 * Fully resolved property set for a style after inheritance chain
 * application. Each bag is a PropertyBag: it answers `get` and `has` for
 * one property at a time, with the raw ODF attribute value string exactly
 * as it appears in the XML, and holds no copy of the parents' properties
 * (T4: DS4-14); conversion to CSS units is the responsibility of the
 * renderer, not the registry.
 *
 * Four bags mirror ODF's own property grouping:
 *  - textProps      — from style:text-properties
 *  - paragraphProps — from style:paragraph-properties
 *  - cellProps      — from style:table-cell-properties,
 *                     style:table-row-properties, and
 *                     style:table-column-properties
 *  - graphicProps   — from style:graphic-properties (Tier 3)
 *
 * A bag answers one property at a time, nearest style first, as T2 §16.2
 * determines a value. It holds no copy of its parents' properties: a copy
 * would make every style hold every attribute above it, so a chain's cost
 * would grow with its depth (T4: DS4-4, DS4-14).
 */
export interface PropertyBag {
  get(key: string): string | undefined;
  has(key: string): boolean;
}

export interface ResolvedStyle {
  textProps: PropertyBag;
  paragraphProps: PropertyBag;
  cellProps: PropertyBag;
  /** Attributes from style:graphic-properties. Used to resolve style:wrap. */
  graphicProps: PropertyBag;
}

/**
 * The style registry produced by buildRegistry().
 *
 * Treat this as an opaque handle; always access it through resolve().
 * The internal maps are exposed on the interface so unit tests can
 * inspect intermediate state without needing extra accessors.
 */
export interface StyleRegistry {
  /** style:font-face style:name → svg:font-family value. */
  fontFaces: Map<string, string>;
  /** "family:name" → raw properties for named styles (style:style). */
  named: Map<string, RawStyle>;
  /** "family:name" → raw properties for automatic styles. */
  automatic: Map<string, RawStyle>;
  /** "family" → default properties (style:default-style). */
  defaults: Map<string, RawStyle>;
  /** "family:name" → cached resolved result (populated lazily). */
  cache: Map<string, ResolvedStyle>;
  /**
   * Raw style → its resolved result, for every style a walk has passed.
   * Keyed by the style itself, not its name: an automatic and a named style
   * may share a "family:name" key (T2 §19.502.2), and a parent is always
   * the named one (T2 §19.510).
   */
  resolved: Map<RawStyle, Layer>;
  /** "family" → the family's floor: its default style, or nothing. */
  floors: Map<string, Layer>;
  /**
   * One line per cycle resolve() met, naming the style not followed
   * (T4: DS4-12, DS4-13). Internal: it is published when readOdt gets its
   * warnings channel, a named pending exception to C-2 (DS4-12).
   */
  notes: string[];
}

// ============================================================
// Internal types
// ============================================================

/**
 * Raw (unresolved) properties for a single style element.
 * Stored before chain resolution so the walk can be done lazily.
 */
interface RawStyle {
  family: string;
  /** style:name, kept for the record of a cycle. Absent on default styles. */
  name?: string;
  /**
   * style:parent-style-name, on automatic and named styles alike: both may
   * name a parent, and the parent is always a named style (T2 §19.510).
   */
  parentName?: string;
  /** style:display-name — human-readable label, preserved for consumers. */
  displayName?: string;
  textProps: Map<string, string>;
  paragraphProps: Map<string, string>;
  cellProps: Map<string, string>;
  /** Attributes from style:graphic-properties. Tier 3 addition. */
  graphicProps: Map<string, string>;
}

// ============================================================
// Internal XML navigation helpers
// ============================================================

/** Return the first direct element child with the given tag, or undefined. */
function findChild(node: XmlElementNode, tag: string): XmlElementNode | undefined {
  for (const child of node.children) {
    if (child.type === "element" && child.tag === tag) return child;
  }
  return undefined;
}

/** Return all direct element children with the given tag. */
function findChildren(node: XmlElementNode, tag: string): XmlElementNode[] {
  const result: XmlElementNode[] = [];
  for (const child of node.children) {
    if (child.type === "element" && child.tag === tag) result.push(child);
  }
  return result;
}

// ============================================================
// Property collection
// ============================================================

/**
 * The ODF property element tags that map to each of our four bags.
 * A single style element may contain more than one of these children.
 */
const TEXT_PROPS_TAG = "style:text-properties";
const PARA_PROPS_TAG = "style:paragraph-properties";
const GRAPHIC_PROPS_TAG = "style:graphic-properties";

/**
 * The style:paragraph-properties attributes that inherit as one setting
 * (T4: D106-1). T1: all three are optional members of one interleave on
 * style:paragraph-properties (rng:12465, 12474, 12479).
 */
const LINE_HEIGHT_ATTRS = [
  "fo:line-height",
  "style:line-height-at-least",
  "style:line-spacing",
] as const;

/**
 * Tags whose attributes all land in cellProps.
 * table-cell, table-row, and table-column properties are merged into
 * one bag because a cell resolver looks up a single style name that
 * may carry any of them.
 */
const CELL_PROPS_TAGS = new Set([
  "style:table-cell-properties",
  "style:table-row-properties",
  "style:table-column-properties",
  "style:table-properties",
]);

/**
 * Collect all properties from the children of a style element into
 * a fresh RawStyle, without resolving inheritance.
 */
function collectRawStyle(
  styleEl: XmlElementNode,
  family: string,
  parentName?: string,
  displayName?: string,
  name?: string,
): RawStyle {
  const textProps = new Map<string, string>();
  const paragraphProps = new Map<string, string>();
  const cellProps = new Map<string, string>();
  const graphicProps = new Map<string, string>();

  for (const child of styleEl.children) {
    if (child.type !== "element") continue;

    if (child.tag === TEXT_PROPS_TAG) {
      for (const [k, v] of Object.entries(child.attrs)) {
        textProps.set(k, v);
      }
    } else if (child.tag === PARA_PROPS_TAG) {
      for (const [k, v] of Object.entries(child.attrs)) {
        paragraphProps.set(k, v);
      }
    } else if (child.tag === GRAPHIC_PROPS_TAG) {
      for (const [k, v] of Object.entries(child.attrs)) {
        graphicProps.set(k, v);
      }
    } else if (CELL_PROPS_TAGS.has(child.tag)) {
      for (const [k, v] of Object.entries(child.attrs)) {
        cellProps.set(k, v);
      }
    }
  }

  return {
    family,
    name,
    parentName,
    displayName,
    textProps,
    paragraphProps,
    cellProps,
    graphicProps,
  };
}

// ============================================================
// Font face scanning
// ============================================================

/**
 * Scan an office:font-face-decls element and populate the fontFaces map.
 * ODF §14.6: style:font-face gives each font a name; svg:font-family is
 * the CSS-usable family string (may include quotes, e.g. "'Times New Roman'").
 * Later entries win so content.xml overrides styles.xml for the same name.
 */
function scanFontFaces(container: XmlElementNode, fontFaces: Map<string, string>): void {
  for (const child of findChildren(container, "style:font-face")) {
    const name = child.attrs["style:name"];
    const family = child.attrs["svg:font-family"];
    if (name && family) {
      fontFaces.set(name, family);
    }
  }
}

// ============================================================
// Style container scanning
// ============================================================

/**
 * Scan a container element (office:styles or office:automatic-styles) and
 * populate the named, automatic, or defaults maps as appropriate.
 *
 * @param container    - The styles container element.
 * @param isAutomatic  - True when scanning office:automatic-styles.
 * @param named        - Named style map (mutated in place).
 * @param automatic    - Automatic style map (mutated in place).
 * @param defaults     - Default style map (mutated in place).
 */
function scanStylesContainer(
  container: XmlElementNode,
  isAutomatic: boolean,
  named: Map<string, RawStyle>,
  automatic: Map<string, RawStyle>,
  defaults: Map<string, RawStyle>,
): void {
  for (const child of container.children) {
    if (child.type !== "element") continue;

    if (child.tag === "style:default-style") {
      const family = child.attrs["style:family"];
      if (!family) continue;
      const raw = collectRawStyle(child, family);
      defaults.set(family, raw);
      continue;
    }

    if (child.tag === "style:style") {
      const name = child.attrs["style:name"];
      const family = child.attrs["style:family"];
      if (!name || !family) continue;

      const parentName = child.attrs["style:parent-style-name"];
      const displayName = child.attrs["style:display-name"];
      const raw = collectRawStyle(child, family, parentName, displayName, name);
      const key = `${family}:${name}`;

      if (isAutomatic) {
        automatic.set(key, raw);
      } else {
        named.set(key, raw);
      }
      continue;
    }
  }
}

// ============================================================
// Registry construction
// ============================================================

/**
 * Build a StyleRegistry from parsed content.xml and optional styles.xml roots.
 *
 * Scan order (later wins for the same key):
 *  1. styles.xml font-face-decls
 *  2. styles.xml office:styles        → named + defaults
 *  3. styles.xml office:automatic-styles → automatic
 *  4. content.xml font-face-decls
 *  5. content.xml office:styles       → named + defaults
 *  6. content.xml office:automatic-styles → automatic
 *
 * This matches the precedence order used by the existing buildStyleMaps()
 * function in parser.ts so Tier 2 and Tier 1 behaviour are consistent.
 *
 * @param contentRoot - Parsed root of content.xml.
 * @param stylesRoot  - Parsed root of styles.xml, if present in the ZIP.
 * @returns A populated StyleRegistry ready for resolve() calls.
 */
export function buildRegistry(
  contentRoot: XmlElementNode,
  stylesRoot?: XmlElementNode,
): StyleRegistry {
  const fontFaces = new Map<string, string>();
  const named = new Map<string, RawStyle>();
  const automatic = new Map<string, RawStyle>();
  const defaults = new Map<string, RawStyle>();
  const cache = new Map<string, ResolvedStyle>();
  const resolved = new Map<RawStyle, Layer>();

  if (stylesRoot) {
    const fontDecls = findChild(stylesRoot, "office:font-face-decls");
    if (fontDecls) scanFontFaces(fontDecls, fontFaces);

    const namedEl = findChild(stylesRoot, "office:styles");
    if (namedEl) scanStylesContainer(namedEl, false, named, automatic, defaults);

    const autoEl = findChild(stylesRoot, "office:automatic-styles");
    if (autoEl) scanStylesContainer(autoEl, true, named, automatic, defaults);
  }

  const contentFontDecls = findChild(contentRoot, "office:font-face-decls");
  if (contentFontDecls) scanFontFaces(contentFontDecls, fontFaces);

  const contentNamedEl = findChild(contentRoot, "office:styles");
  if (contentNamedEl) scanStylesContainer(contentNamedEl, false, named, automatic, defaults);

  const contentAutoEl = findChild(contentRoot, "office:automatic-styles");
  if (contentAutoEl) scanStylesContainer(contentAutoEl, true, named, automatic, defaults);

  return { fontFaces, named, automatic, defaults, cache, resolved, floors: new Map(), notes: [] };
}

// ============================================================
// Resolution
// ============================================================

type BagName = "textProps" | "paragraphProps" | "cellProps" | "graphicProps";
const IS_LINE_HEIGHT: ReadonlySet<string> = new Set(LINE_HEIGHT_ATTRS);

/**
 * One style in a resolved chain: its own properties and the layer of its
 * parent. The floor of a family is its default style (T2 §16.2, §16.4,
 * §19.510), or a layer with no properties when the family has none.
 * `memo` keeps, per bag, the answer to each property asked, so each style
 * answers each property once whatever order the body asks in.
 */
interface Layer {
  own: RawStyle | undefined;
  parent: Layer | undefined;
  memo: Record<BagName, Map<string, string | undefined>>;
  /** The nearest layer that sets any line-height attribute (T4: D106-1). */
  lineHeightFrom?: Layer | null;
}

function newLayer(own: RawStyle | undefined, parent: Layer | undefined): Layer {
  return {
    own,
    parent,
    memo: {
      textProps: new Map(),
      paragraphProps: new Map(),
      cellProps: new Map(),
      graphicProps: new Map(),
    },
  };
}

function floorOf(registry: StyleRegistry, family: string): Layer {
  let floor = registry.floors.get(family);
  if (!floor) {
    floor = newLayer(registry.defaults.get(family), undefined);
    registry.floors.set(family, floor);
  }
  return floor;
}

/**
 * The nearest layer, the start included, whose own paragraph properties set
 * any line-height attribute; null when none does. The three attributes are
 * one setting: that layer supplies all three, and none is inherited past it
 * (T4: D106-1; T3 basis: tests/reader/fixtures/line-height-*.odt).
 */
function lineHeightFrom(start: Layer): Layer | null {
  const walked: Layer[] = [];
  let found: Layer | null = null;
  for (let l: Layer | undefined = start; l; l = l.parent) {
    if (l.lineHeightFrom !== undefined) {
      found = l.lineHeightFrom;
      break;
    }
    walked.push(l);
    if (l.own && LINE_HEIGHT_ATTRS.some((a) => l.own!.paragraphProps.has(a))) {
      found = l;
      break;
    }
  }
  for (const l of walked) l.lineHeightFrom = found;
  return found;
}

/**
 * One property of one bag, nearest style first: the first layer whose own
 * properties hold it supplies it (T2 §16.2: "If the formatting property is
 * present in that style, its value is used", else the parent's, up to a
 * style with no parent, then the default style). Each layer passed keeps
 * the answer.
 */
function lookUp(start: Layer, bag: BagName, key: string): string | undefined {
  if (bag === "paragraphProps" && IS_LINE_HEIGHT.has(key)) {
    return lineHeightFrom(start)?.own?.paragraphProps.get(key);
  }
  const walked: Layer[] = [];
  let value: string | undefined;
  for (let l: Layer | undefined = start; l; l = l.parent) {
    const memo = l.memo[bag];
    if (memo.has(key)) {
      value = memo.get(key);
      break;
    }
    walked.push(l);
    const own = l.own?.[bag];
    if (own?.has(key)) {
      value = own.get(key);
      break;
    }
  }
  for (const l of walked) l.memo[bag].set(key, value);
  return value;
}

function view(layer: Layer): ResolvedStyle {
  const bagView = (bag: BagName): PropertyBag => ({
    get: (key) => lookUp(layer, bag, key),
    has: (key) => lookUp(layer, bag, key) !== undefined,
  });
  return {
    textProps: bagView("textProps"),
    paragraphProps: bagView("paragraphProps"),
    cellProps: bagView("cellProps"),
    graphicProps: bagView("graphicProps"),
  };
}

/**
 * The record of one cycle of `count` styles, in DS4-13's words; `cut` is the
 * style not followed. Document text goes through core's excerpt(), the
 * repo's one limit on echoed text (T4: DS4-13, MR-4).
 */
function cycleNote(family: string, cut: RawStyle, count: number): string {
  const who = `${family} style "${excerpt(cut.name ?? "")}"`;
  if (count === 1) {
    return `${who}: style:parent-style-name names the style itself — resolved with no parent`;
  }
  const others =
    count === 2 ? "the other 1 keeps its parent" : `the other ${count - 1} keep their parents`;
  return `${who}: style:parent-style-name "${excerpt(cut.parentName ?? "")}" closes a cycle of ${count} styles, and this style is defined last of them — not followed; ${others}`;
}

/**
 * Each named style's position in the order scanStylesContainer met it: the
 * insertion order of registry.named (styles.xml office:styles first, then
 * content.xml office:styles). This is "defined last" in DS4-10. Built once per
 * registry, the first time a cycle is met. A name defined twice keeps the
 * first one's position (Map.set on an existing key): what the registry does
 * today, left unchanged (T4: DS4-8, DS4-10).
 */
const ORDERS = new WeakMap<StyleRegistry, Map<RawStyle, number>>();
function definitionOrder(registry: StyleRegistry): Map<RawStyle, number> {
  let order = ORDERS.get(registry);
  if (!order) {
    order = new Map();
    let i = 0;
    for (const s of registry.named.values()) order.set(s, i++);
    ORDERS.set(registry, order);
  }
  return order;
}

/**
 * Resolve a style name to its fully-computed property set.
 *
 * Resolution algorithm (child properties always win over parent):
 *  1. Look up the style in automatic first, then named (see the header).
 *  2. Walk the parentName chain nearest first, among named styles only
 *     (T2 §19.510), and stop at the first of: a style already resolved, a
 *     style with no parent (T2 §16.2), a parent name with no named style of
 *     the family (unchanged, T4: DS4-8), or a style already on this walk.
 *  3. A style already on this walk closes a cycle. T2 §16.2 and §19.510 say
 *     nothing of cycles. The member defined last in the order the registry
 *     met them resolves as a style with no parent: its own properties over
 *     the family default (T2 §19.510). Every other member keeps the parent
 *     it names. The cycle is recorded once (T4: DS4-10, DS4-12, DS4-13).
 *  4. Link each style on the walk to its parent's layer, the family default
 *     being the root (T2 §16.2, §16.4, §19.510). Each layer is kept, so a
 *     later walk stops at it. A property is read from the layers when it is
 *     asked for, nearest first (lookUp; T4: D106-1 for line height).
 *  5. Cache and return the result.
 *
 * A name not found in either map resolves to the family's default style
 * (or to no properties when the family has none).
 *
 * @param registry - Registry produced by buildRegistry().
 * @param family   - ODF style family, e.g. "text", "paragraph", "graphic".
 * @param name     - The style:name value to resolve.
 * @returns The style's properties, one bag per property element group.
 */
export function resolve(registry: StyleRegistry, family: string, name: string): ResolvedStyle {
  const cacheKey = `${family}:${name}`;
  const cached = registry.cache.get(cacheKey);
  if (cached) return cached;

  // 1. Find the starting style.
  const start: RawStyle | undefined =
    registry.automatic.get(cacheKey) ?? registry.named.get(cacheKey);
  if (!start) {
    const result = view(floorOf(registry, family));
    registry.cache.set(cacheKey, result);
    return result;
  }

  // 2. Walk up, nearest first, keeping a record of the styles on this walk.
  const path: RawStyle[] = [];
  const onPath = new Map<RawStyle, number>();
  let base: Layer | undefined;
  let cycleAt = -1;
  let node: RawStyle | undefined = start;
  while (node) {
    const done = registry.resolved.get(node);
    if (done) {
      base = done;
      break;
    }
    const at = onPath.get(node);
    if (at !== undefined) {
      cycleAt = at;
      break;
    }
    onPath.set(node, path.length);
    path.push(node);
    const parentName = node.parentName;
    if (!parentName) break;
    node = registry.named.get(`${family}:${parentName}`);
  }

  // 3. A cycle: path[cycleAt..] are its styles. The one defined last in the registry's order gets no
  //    parent; every other keeps the parent it names. T2 §16.2 and §19.510 are silent on cycles.
  //    T4: DS4-10. T3: LibreOffice Writer 26.8.3.1 drops the same link
  //    (tests/reader/fixtures/parent-cycle-*-libreoffice.fodt).
  let end = path.length;
  if (cycleAt >= 0) {
    const floor = floorOf(registry, family);
    const order = definitionOrder(registry);
    let cut = cycleAt;
    for (let i = cycleAt + 1; i < path.length; i++)
      if (order.get(path[i])! > order.get(path[cut])!) cut = i;
    // path[i] names path[i + 1], and the last names path[cycleAt]. Built back from the cut style,
    // each layer is the parent of the next one built.
    const size = path.length - cycleAt;
    let parent = floor;
    for (let k = 0; k < size; k++) {
      const i = cut - k >= cycleAt ? cut - k : cut - k + size;
      parent = newLayer(path[i], parent);
      registry.resolved.set(path[i], parent);
    }
    registry.notes.push(cycleNote(family, path[cut], size));
    base = registry.resolved.get(path[cycleAt]);
    end = cycleAt;
  }

  // 4. Back from the far end to the start, each linked to its parent.
  let parent = base ?? floorOf(registry, family);
  for (let i = end - 1; i >= 0; i--) {
    parent = newLayer(path[i], parent);
    registry.resolved.set(path[i], parent);
  }

  // 5. Cache and return.
  const result = view(registry.resolved.get(start) as Layer);
  registry.cache.set(cacheKey, result);
  return result;
}

// ============================================================
// Font family resolution helper
// ============================================================

/**
 * Resolve a font name to a CSS-ready font-family string.
 *
 * ODF priority order (§15.4.26 and §15.4.27):
 *  1. fo:font-family — a direct CSS font-family value; use as-is.
 *  2. style:font-name — a reference into office:font-face-decls;
 *     resolve through the fontFaces map to get svg:font-family.
 *
 * Returns undefined if neither attribute is present or if style:font-name
 * does not resolve to a known font face.
 *
 * @param textProps - The resolved textProps PropertyBag for a style: it
 *   answers `get` and `has` one property at a time and holds no copy of the
 *   parents' properties (T4: DS4-14).
 * @param fontFaces - The registry's fontFaces map.
 * @returns CSS font-family string, or undefined if not set.
 */
export function resolveFontFamily(
  textProps: PropertyBag,
  fontFaces: Map<string, string>,
): string | undefined {
  const direct = textProps.get("fo:font-family");
  if (direct) return direct;

  const fontName = textProps.get("style:font-name");
  if (fontName) return fontFaces.get(fontName);

  return undefined;
}
