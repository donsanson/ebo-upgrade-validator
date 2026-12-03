// Strict, dependency-free XML scanner for engineering exports.
//
// Why not DOMParser: tools that patch XML need the exact character offsets of
// every tag, DTD/entity declarations must be refused (XXE, entity expansion),
// and the same code must run in Node tests.
//
// Element node: { tag, attrs: Map, children, start, openEnd, closeStart, end, selfClosing, parent }
//   text.slice(start, openEnd) is the opening tag, text.slice(closeStart, end) the closing tag
//   (closeStart === -1 for a self-closing element).
// Other children: { type: "text" | "comment" | "pi" | "cdata", value }.

export const MAX_BYTES = 32 * 1024 * 1024;
const PREDEFINED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * Decode export bytes. UTF-8 (BOM optional, invalid sequences refused) or UTF-16 with BOM.
 * @param {Uint8Array} bytes
 * @returns {{text: string, bom: boolean, encoding: string}}
 */
export function decodeXml(bytes) {
  if (bytes.length > MAX_BYTES) throw new Error("XML exceeds size limit");
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), bom: true, encoding: "utf-16le" };
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return { text: new TextDecoder("utf-16be").decode(bytes.subarray(2)), bom: true, encoding: "utf-16be" };
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bom ? bytes.subarray(3) : bytes);
    return { text, bom, encoding: "utf-8" };
  } catch {
    throw new Error("XML is not valid UTF-8");
  }
}

function lineOf(text, index) {
  let n = 1;
  for (let i = text.indexOf("\n"); i !== -1 && i < index; i = text.indexOf("\n", i + 1)) n++;
  return n;
}

function decodeEntities(value, text, at) {
  if (!value.includes("&")) return value;
  return value.replace(/&([^;&\s<]*);?/g, (match, name) => {
    if (!match.endsWith(";")) throw new Error(`Malformed XML at line ${lineOf(text, at)}: bare "&"`);
    if (name in PREDEFINED) return PREDEFINED[name];
    const m = /^#(?:x([0-9a-fA-F]+)|([0-9]+))$/.exec(name);
    if (m) return String.fromCodePoint(parseInt(m[1] ?? m[2], m[1] ? 16 : 10));
    throw new Error("DTD/entity declarations are unsupported");
  });
}

/**
 * Parse XML text into an element tree with offsets.
 * @param {string} text
 * @param {{maxNodes?: number, maxDepth?: number}} [limits]
 * @returns {object} the root element
 */
export function parseXml(text, { maxNodes = 250_000, maxDepth = 128 } = {}) {
  const fail = (msg, at) => {
    throw new Error(`Malformed XML at line ${lineOf(text, at)}: ${msg}`);
  };
  const stack = [];
  let root = null;
  let count = 0;
  let pos = 0;
  const n = text.length;
  const addChild = (node) => stack.length && stack[stack.length - 1].children.push(node);

  while (pos < n) {
    const lt = text.indexOf("<", pos);
    const textEnd = lt === -1 ? n : lt;
    if (textEnd > pos) {
      const raw = text.slice(pos, textEnd);
      if (stack.length) addChild({ type: "text", value: decodeEntities(raw, text, pos) });
      else if (raw.trim()) fail("text outside the root element", pos);
      pos = textEnd;
      if (lt === -1) break;
    }
    if (text.startsWith("<?", pos)) {
      const end = text.indexOf("?>", pos + 2);
      if (end === -1) fail("unterminated processing instruction", pos);
      const body = text.slice(pos + 2, end);
      if (!/^xml(\s|$)/.test(body)) addChild({ type: "pi", value: body });
      pos = end + 2;
    } else if (text.startsWith("<!--", pos)) {
      const end = text.indexOf("-->", pos + 4);
      if (end === -1) fail("unterminated comment", pos);
      addChild({ type: "comment", value: text.slice(pos + 4, end) });
      pos = end + 3;
    } else if (text.startsWith("<![CDATA[", pos)) {
      const end = text.indexOf("]]>", pos + 9);
      if (end === -1 || !stack.length) fail("misplaced CDATA section", pos);
      addChild({ type: "cdata", value: text.slice(pos + 9, end) });
      pos = end + 3;
    } else if (text.startsWith("<!", pos)) {
      throw new Error("DTD/entity declarations are unsupported");
    } else if (text.startsWith("</", pos)) {
      const end = text.indexOf(">", pos);
      if (end === -1) fail("unterminated closing tag", pos);
      const tag = text.slice(pos + 2, end).trim();
      const open = stack.pop();
      if (!open || open.tag !== tag) fail(`unexpected </${tag}>`, pos);
      open.closeStart = pos;
      open.end = end + 1;
      pos = end + 1;
    } else {
      // Opening tag.
      const start = pos;
      let i = pos + 1;
      while (i < n && !/[\s/>]/.test(text[i])) i++;
      const tag = text.slice(pos + 1, i);
      if (!tag) fail("missing element name", pos);
      if (root && !stack.length) fail("content after the root element", pos);
      const attrs = new Map();
      let selfClosing = false;
      for (;;) {
        while (i < n && /\s/.test(text[i])) i++;
        if (i >= n) fail(`unterminated <${tag}>`, start);
        if (text[i] === ">") {
          i++;
          break;
        }
        if (text[i] === "/" && text[i + 1] === ">") {
          selfClosing = true;
          i += 2;
          break;
        }
        const eq = text.indexOf("=", i);
        if (eq === -1) fail(`malformed attribute in <${tag}>`, i);
        const name = text.slice(i, eq).trim();
        if (!name || /[\s<>"']/.test(name)) fail(`malformed attribute in <${tag}>`, i);
        let q = eq + 1;
        while (q < n && /\s/.test(text[q])) q++;
        const quote = text[q];
        if (quote !== '"' && quote !== "'") fail(`unquoted attribute ${name}`, i);
        const close = text.indexOf(quote, q + 1);
        if (close === -1) fail(`unterminated attribute ${name}`, i);
        const raw = text.slice(q + 1, close);
        if (raw.includes("<")) fail(`"<" in attribute ${name}`, i);
        if (attrs.has(name)) fail(`duplicate attribute ${name}`, i);
        attrs.set(name, decodeEntities(raw, text, q));
        i = close + 1;
      }
      if (++count > maxNodes) throw new Error("XML exceeds structural limits");
      const node = {
        tag,
        attrs,
        children: [],
        start,
        openEnd: i,
        closeStart: -1,
        end: i,
        selfClosing,
        parent: stack[stack.length - 1] || null,
      };
      addChild(node);
      if (!root) root = node;
      if (!selfClosing) {
        stack.push(node);
        if (stack.length > maxDepth) throw new Error("XML exceeds structural limits");
      }
      pos = i;
    }
  }
  if (stack.length) fail(`<${stack[stack.length - 1].tag}> is not closed`, stack[stack.length - 1].start);
  if (!root) throw new Error("Malformed XML: no root element");
  return root;
}

/** Element children, optionally only those with the given tag. */
export const elements = (node, tag) => node.children.filter((c) => c.tag !== undefined && (tag === undefined || c.tag === tag));
/** First element child with the tag, or null. */
export const element = (node, tag) => node.children.find((c) => c.tag === tag) || null;
/** Attribute value or fallback. */
export const attr = (node, name, fallback = null) => (node.attrs.has(name) ? node.attrs.get(name) : fallback);

/**
 * Canonical string of a tree: tag, sorted attributes, text, comments, PIs and
 * child order. Two trees are equal for preservation purposes when their
 * signatures are equal (self-closing vs empty element is not significant).
 */
export function signature(node) {
  const out = [];
  const walk = (x) => {
    if (x.tag === undefined) {
      out.push(`${x.type}:${JSON.stringify(x.value)}`);
      return;
    }
    const attrs = [...x.attrs].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    out.push(`<${x.tag}${JSON.stringify(attrs)}`);
    // Adjacent text nodes are merged so the result does not depend on how text was split.
    let pending = null;
    for (const c of x.children) {
      if (c.type === "text") {
        pending = (pending ?? "") + c.value;
        continue;
      }
      if (pending !== null) {
        out.push(`text:${JSON.stringify(pending)}`);
        pending = null;
      }
      walk(c);
    }
    if (pending !== null) out.push(`text:${JSON.stringify(pending)}`);
    out.push(`</${x.tag}>`);
  };
  walk(node);
  return out.join("\n");
}
