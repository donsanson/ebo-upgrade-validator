// Narrow text insertions into UTF-8 ObjectSet exports, with an independent preservation audit.
// Ported from 3.0/4.0 patcher.py. PROTECTED: change only with test/binding-patcher.test.mjs passing.
//
// Guarantees: the output re-parses; its references equal the original ones plus exactly the
// selected ones; removing the added references (and any <PI> created for them) gives back the
// original document tree, including comments, processing instructions, text and order.

import { decodeXml, parseXml, elements, attr, signature } from "../../core/xml.js";
import { readExportText } from "./reader.js";
import { endpointKey, pathKey, bindingKey, sortAttributes } from "./domain.js";

/** Python xml.sax.saxutils.quoteattr. */
export function quoteAttr(value) {
  let s = String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  s = s.replace(/\n/g, "&#10;").replace(/\r/g, "&#13;").replace(/\t/g, "&#9;");
  if (s.includes('"')) return s.includes("'") ? `"${s.replace(/"/g, "&quot;")}"` : `'${s}'`;
  return `"${s}"`;
}

/** OI elements and their direct PI children inside ExportedObjects, keyed by path. */
function index(root, server) {
  const objects = new Map();
  const properties = new Map();
  const exported = elements(root, "ExportedObjects")[0];
  const walk = (node, path) => {
    for (const oi of elements(node, "OI")) {
      const p = [...path, attr(oi, "NAME")];
      objects.set(pathKey(p), oi);
      for (const pi of elements(oi, "PI")) properties.set(`${pathKey(p)}\n${attr(pi, "Name")}`, pi);
      walk(oi, p);
    }
  };
  if (exported) walk(exported, server);
  return { objects, properties };
}

const encodeUtf8 = (text, bom) => {
  const body = new TextEncoder().encode(text);
  if (!bom) return body;
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
};

/**
 * Insert the selected references into one export.
 * @param {Uint8Array} bytes original export
 * @param {object} doc the parsed export (reader.js) of these bytes
 * @param {object[]} edges bindings whose destination is in this export
 * @returns {{bytes: Uint8Array, text: string, original: string, edits: {start: number, end: number, insert: string}[]}}
 */
export function patch(bytes, doc, edges) {
  const decoded = decodeXml(bytes);
  if (decoded.encoding !== "utf-8" || decoded.text.includes("\u0000")) throw new Error("Export writer supports UTF-8 only");
  const original = readExportText(decoded.text, doc); // security/profile checks on exactly these bytes
  const text = decoded.text;
  const root = parseXml(text);
  const { objects, properties } = index(root, original.location);
  const existing = new Set(original.bindings.map((e) => endpointKey(e.destination)));

  // Group the new references per element they are inserted into, so several references
  // into one self-closing element become one edit (4.0 would have produced overlapping edits).
  const seen = new Set();
  const groups = new Map(); // element -> { node, fragments: [] }
  for (const edge of edges) {
    const key = endpointKey(edge.destination);
    if (seen.has(key)) throw new Error("Duplicate destination change");
    seen.add(key);
    if (existing.has(key)) throw new Error("Occupied destination");
    const oi = objects.get(pathKey(edge.destination.path));
    if (!oi) throw new Error("Destination missing from document");
    const reference = "<Reference " + edge.attributes.map(([k, v]) => `${k}=${quoteAttr(v)}`).join(" ") + "/>";
    const pi = properties.get(`${pathKey(edge.destination.path)}\n${edge.destination.property}`);
    const target = pi || oi;
    const fragment = pi ? reference : `<PI Name=${quoteAttr(edge.destination.property)}>${reference}</PI>`;
    if (!groups.has(target)) groups.set(target, []);
    groups.get(target).push(fragment);
  }
  const edits = [...groups].map(([node, fragments]) =>
    node.selfClosing
      ? { start: node.openEnd - 2, end: node.openEnd, insert: ">" + fragments.join("") + `</${node.tag}>` }
      : { start: node.closeStart, end: node.closeStart, insert: fragments.join("") },
  );
  edits.sort((a, b) => a.start - b.start);
  let result = "";
  let at = 0;
  for (const e of edits) {
    result += text.slice(at, e.start) + e.insert;
    at = e.end;
  }
  result += text.slice(at);

  // Audit 1: the references are exactly the original ones plus the selected ones.
  const after = readExportText(result, doc);
  const want = new Set([...original.bindings, ...edges].map(bindingKey));
  const got = new Set(after.bindings.map(bindingKey));
  if (after.bindings.length !== original.bindings.length + edges.length || got.size !== want.size || [...want].some((k) => !got.has(k)))
    throw new Error("Unexpected output reference delta");

  // Audit 2: remove only the authorized additions; the tree must equal the original exactly.
  const oldIndex = index(root, original.location);
  const newRoot = parseXml(result);
  const newIndex = index(newRoot, original.location);
  for (const edge of edges) {
    const path = pathKey(edge.destination.path);
    const pi = newIndex.properties.get(`${path}\n${edge.destination.property}`);
    const refs = pi ? elements(pi, "Reference") : [];
    if (refs.length !== 1 || JSON.stringify(sortAttributes([...refs[0].attrs])) !== JSON.stringify(edge.attributes))
      throw new Error("Unexpected added reference");
    pi.children.splice(pi.children.indexOf(refs[0]), 1);
    if (!oldIndex.properties.has(`${path}\n${edge.destination.property}`)) {
      const oi = newIndex.objects.get(path);
      oi.children.splice(oi.children.indexOf(pi), 1);
    }
  }
  if (signature(root) !== signature(newRoot)) throw new Error("Unrelated XML content changed");
  return { bytes: encodeUtf8(result, decoded.bom), text: result, original: text, edits };
}
