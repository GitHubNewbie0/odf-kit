import type { Parser } from "../../types/public.js";
import { parseXml } from "../../core/xml-read/index.js";

/**
 * The odf-kit default parser. Exposes parseXml as a function conforming to
 * the public Parser contract type, suitable for use as the default value
 * of the `parser` option in htmlToOdt and related APIs.
 *
 * For substituting alternative parsers (e.g. parse5), see ADAPTERS.md.
 */
export const odfKitParser: Parser = (xml) => parseXml(xml);
