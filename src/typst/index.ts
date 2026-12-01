/**
 * Typst emitter for odf-kit.
 *
 * Converts ODT documents to Typst markup (.typ), written for and tested with
 * Typst 0.15.1, which can then be compiled to PDF:
 *
 *   typst compile document.typ document.pdf
 *
 * Import from "odf-kit/typst" (separate from the main "odf-kit" import
 * so the emitter is only bundled when explicitly needed):
 *
 * ```typescript
 * import { modelToTypst, odtToTypst } from "odf-kit/typst";
 * ```
 *
 * modelToTypst() accepts a pre-parsed OdtDocumentModel and is the primary
 * function. odtToTypst() is a convenience wrapper that calls readOdt() +
 * modelToTypst() in a single step.
 *
 * Both functions are zero-dependency pure functions — no filesystem access,
 * no child process spawning, no Typst installation required at import time.
 * The consumer decides how to use the returned .typ string.
 *
 * The emitter now lives at "odf-kit/odt/to-typst"; this path is preserved
 * for backwards compatibility and re-exports from there.
 */
export { VERSION } from "../version.js";

export { modelToTypst, odtToTypst } from "../odt/to-typst/index.js";
export type { TypstEmitOptions } from "../odt/to-typst/index.js";
