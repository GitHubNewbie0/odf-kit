/**
 * Lightweight XML builder for generating ODF XML documents.
 *
 * Since odf-kit only generates XML (never parses it), a focused builder
 * is simpler and avoids an external dependency. The builder handles
 * proper escaping, namespace prefixes, and serialization.
 */

/** Escape special characters for XML text content. */
export function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Elements whose content is paragraph text (ODF 1.4 Part 3, 6.1.2). White space
 * between their children is significant, so they are serialized without the
 * pretty-printing line breaks used elsewhere.
 */
const PARAGRAPH_CONTENT_TAGS = new Set(["text:p", "text:h", "text:span", "text:a"]);

/** Inline containers inside a paragraph whose children are paragraph text too. */
const INLINE_CONTAINER_TAGS = new Set(["text:span", "text:a"]);

const isWhiteSpace = (ch: string): boolean =>
  ch === " " || ch === "\t" || ch === "\n" || ch === "\r";

/**
 * Encode white space in paragraph text so that ODF consumers keep it: leading
 * spaces, trailing spaces and runs of two or more spaces become <text:s>, tabs
 * become <text:tab/>, and line feeds become <text:line-break/>. A single space
 * between other characters is kept as is. `edges.atStart` / `edges.atEnd` say
 * whether the text sits at the start or end of its paragraph.
 */
function encodeParagraphText(text: string, edges: { atStart: boolean; atEnd: boolean }): string {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "\t") {
      out += "<text:tab/>";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      out += "<text:line-break/>";
      i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
    } else if (ch === " ") {
      let j = i;
      while (j < text.length && text[j] === " ") j++;
      const count = j - i;
      const leading = i === 0 && edges.atStart;
      const trailing = j === text.length && edges.atEnd;
      if (count > 1 || leading || trailing) {
        out += count === 1 ? "<text:s/>" : `<text:s text:c="${count}"/>`;
      } else {
        out += " ".repeat(count);
      }
      i = j;
    } else {
      let j = i;
      while (j < text.length && !isWhiteSpace(text[j]!)) j++;
      out += escapeXml(text.slice(i, j));
      i = j;
    }
  }
  return out;
}

const WHITESPACE_ELEMENT_TAGS = new Set(["text:s", "text:tab", "text:line-break"]);

type ParagraphChild = XmlElement | string;

/** Whether the paragraph content of `child` begins with a white space character. */
function startsWithWhiteSpace(child: ParagraphChild | undefined): boolean {
  if (child === undefined) return false;
  if (typeof child === "string") return child.length > 0 && isWhiteSpace(child[0]!);
  if (WHITESPACE_ELEMENT_TAGS.has(child.tagName)) return true;
  if (INLINE_CONTAINER_TAGS.has(child.tagName)) return startsWithWhiteSpace(child.firstChild());
  return false;
}

/** Whether the paragraph content of `child` ends with a white space character. */
function endsWithWhiteSpace(child: ParagraphChild | undefined): boolean {
  if (child === undefined) return false;
  if (typeof child === "string") return child.length > 0 && isWhiteSpace(child[child.length - 1]!);
  if (WHITESPACE_ELEMENT_TAGS.has(child.tagName)) return true;
  if (INLINE_CONTAINER_TAGS.has(child.tagName)) {
    return endsWithWhiteSpace(child.lastChild());
  }
  return false;
}

/** Escape special characters for XML attribute values. */
export function escapeAttr(value: string): string {
  return escapeXml(value).replace(/"/g, "&quot;");
}

/**
 * An XML element that can be built up and serialized.
 */
export class XmlElement {
  readonly tagName: string;
  private attributes: [string, string][] = [];
  private children: (XmlElement | string)[] = [];

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  /** First child, or undefined when the element is empty. */
  firstChild(): XmlElement | string | undefined {
    return this.children[0];
  }

  /** Last child, or undefined when the element is empty. */
  lastChild(): XmlElement | string | undefined {
    return this.children[this.children.length - 1];
  }

  /** Set an attribute on this element. Returns this for chaining. */
  attr(name: string, value: string): this {
    this.attributes.push([name, value]);
    return this;
  }

  /** Append a child element. Returns the child for further building. */
  appendChild(child: XmlElement): XmlElement {
    this.children.push(child);
    return child;
  }

  /** Set the text content of this element. Returns this for chaining. */
  text(content: string): this {
    this.children.push(content);
    return this;
  }

  /**
   * Serialize the children of a paragraph or of an inline container in it.
   * `atStart` / `atEnd` tell whether the first / last child is at the start /
   * end of the enclosing paragraph.
   */
  private serializeParagraphChildren(atStart: boolean, atEnd: boolean): string {
    const kids = this.children;
    return kids
      .map((child, i) => {
        // A space next to white space in a neighbouring node is part of a
        // white space run, so it is encoded like a leading or trailing space.
        const childAtStart = (atStart && i === 0) || (i > 0 && endsWithWhiteSpace(kids[i - 1]));
        const childAtEnd =
          (atEnd && i === kids.length - 1) ||
          (i < kids.length - 1 && startsWithWhiteSpace(kids[i + 1]));
        if (typeof child === "string") {
          return encodeParagraphText(child, { atStart: childAtStart, atEnd: childAtEnd });
        }
        if (INLINE_CONTAINER_TAGS.has(child.tagName)) {
          const attrs = child.attributes.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
          if (child.children.length === 0) {
            return `<${child.tagName}${attrs}/>`;
          }
          return `<${child.tagName}${attrs}>${child.serializeParagraphChildren(childAtStart, childAtEnd)}</${child.tagName}>`;
        }
        return child.serialize(0, true);
      })
      .join("");
  }

  /** Serialize this element and its children to an XML string. */
  serialize(indent: number = 0, compact: boolean = false): string {
    const attrs = this.attributes.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");

    if (this.children.length === 0) {
      return `<${this.tagName}${attrs}/>`;
    }

    // Paragraph content: no pretty-printing, and preserve white space in text.
    // An empty paragraph keeps the self-closing form.
    if ((this.tagName === "text:p" || this.tagName === "text:h") && this.children.length > 0) {
      return `<${this.tagName}${attrs}>${this.serializeParagraphChildren(true, true)}</${this.tagName}>`;
    }

    // If the only child is text, keep it on one line
    if (this.children.length === 1 && typeof this.children[0] === "string") {
      return `<${this.tagName}${attrs}>${escapeXml(this.children[0])}</${this.tagName}>`;
    }

    // Compact mode: no whitespace between tags
    if (compact || PARAGRAPH_CONTENT_TAGS.has(this.tagName)) {
      const childStr = this.children
        .map((child) => {
          if (typeof child === "string") {
            return escapeXml(child);
          }
          return child.serialize(0, true);
        })
        .join("");
      return `<${this.tagName}${attrs}>${childStr}</${this.tagName}>`;
    }

    // Otherwise, serialize children on separate lines
    const childStr = this.children
      .map((child) => {
        if (typeof child === "string") {
          return escapeXml(child);
        }
        return child.serialize(indent + 1);
      })
      .join("\n");

    return `<${this.tagName}${attrs}>\n${childStr}\n</${this.tagName}>`;
  }
}

/**
 * Create a new XML element.
 */
export function el(tagName: string): XmlElement {
  return new XmlElement(tagName);
}

/**
 * Wrap an XmlElement as a complete XML document with declaration.
 */
export function xmlDocument(root: XmlElement): string {
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + root.serialize();
}

/**
 * Wrap an XmlElement as a complete XML document with declaration,
 * serialized without whitespace between tags.
 *
 * Required for LibreOffice settings.xml compatibility — LibreOffice's
 * settings parser is sensitive to whitespace text nodes between config
 * elements and silently ignores view settings (including freeze panes)
 * when they are present.
 */
export function xmlDocumentCompact(root: XmlElement): string {
  return '<?xml version="1.0" encoding="UTF-8"?>' + root.serialize(0, true);
}
