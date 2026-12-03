// Read-only adapter for the EBO ObjectSet export shape (verified 7.1.1.132 / 7.1.2.171).
// Ported from 4.0 engine/xml_reader.py; same checks and messages.

import { decodeXml, parseXml, elements, element, attr } from "../../core/xml.js";
import { absolute, resolve, sortAttributes, isUnder, pathText } from "./domain.js";

const SLOT_TAGS = new Set(["PropertyReference", "ObjectReference", "Variable"]);
const VERSION = /^\d+(?:\.\d+){1,3}$/;

function readTypes(root) {
  const out = [];
  for (const section of elements(root, "Types")) {
    for (const t of elements(section, "ObjectType")) {
      const slots = [];
      for (const tab of elements(t, "PropertyTab")) {
        for (const group of elements(tab, "PropertyGroup")) {
          for (const el of elements(group)) {
            if (!SLOT_TAGS.has(el.tag) || !attr(el, "Name")) continue;
            const kind = element(el, "Type");
            slots.push({
              name: attr(el, "Name"),
              kind: el.tag,
              tab: attr(tab, "Name", ""),
              variableReference: attr(el, "VariableReference", ""),
              readOnly: attr(el, "ReadOnly", "") === "1",
              dataType: kind ? attr(kind, "Value", "") : "",
            });
          }
        }
      }
      out.push({ name: attr(t, "Name", ""), base: attr(t, "Base", ""), displayName: attr(t, "DisplayName", ""), slots });
    }
  }
  return out;
}

/**
 * Parse an export into a Document.
 * @param {string} text decoded XML text
 * Objects exported from a sub-folder (e.g. one graphic) are written directly under the
 * server in the file, but their relative references are relative to where they really
 * live. `location` is that real parent folder (default: the server root).
 * @param {{id: string, name: string, digest: string, location?: string[]}} meta
 * @returns {object} Document { id, name, digest, server, location, version, runtime, exportMode, objects, bindings, unresolved, types, roots }
 */
export function readExportText(text, { id, name, digest, location = null }) {
  const root = parseXml(text);
  if (root.tag !== "ObjectSet") throw new Error("Unsupported XML root/namespace");
  const metadata = element(root, "MetaInformation");
  if (!metadata) throw new Error("Server/version metadata required");
  const meta = (key) => {
    const values = elements(metadata, key);
    if (values.length !== 1 || !attr(values[0], "Value")) throw new Error(`Missing/duplicate metadata: ${key}`);
    return attr(values[0], "Value");
  };
  const server = absolute(meta("ServerFullPath"));
  const version = meta("SourceVersion");
  const runtime = meta("RuntimeVersion");
  if (!VERSION.test(version) || attr(root, "Version") !== version || !VERSION.test(runtime))
    throw new Error("Invalid/inconsistent version metadata");
  const exportMode = attr(root, "ExportMode", "Special");
  if (exportMode !== "Special" && exportMode !== "Standard") throw new Error("Unsupported export mode");
  const base = location ? [...location] : server;
  if (!isUnder(base, server)) throw new Error(`Export location ${pathText(base)} is not on server ${pathText(server)}`);
  const exported = elements(root, "ExportedObjects");
  if (exported.length !== 1) throw new Error("Exactly one ExportedObjects required");

  const objects = [];
  const bindings = [];
  const unresolved = []; // references that cannot be resolved from this location
  const paths = new Set();
  const walk = (node, parent) => {
    const token = attr(node, "NAME", "");
    if (!token || token.includes("/") || token === "." || token === "..") throw new Error("Unsupported/missing object name");
    const path = [...parent, token];
    const key = "/" + path.join("/");
    if (paths.has(key)) throw new Error("Duplicate object path");
    paths.add(key);
    const seen = new Set();
    const properties = new Map();
    for (const pi of elements(node, "PI")) {
      const prop = attr(pi, "Name");
      if (!prop || seen.has(prop)) throw new Error("Missing/duplicate property");
      seen.add(prop);
      if (attr(pi, "Value") !== null) properties.set(prop, attr(pi, "Value"));
      for (const ref of elements(pi, "Reference")) {
        let target;
        try {
          target = resolve(path, attr(ref, "Object", ""), server);
        } catch (e) {
          unresolved.push({ path, property: prop, reference: attr(ref, "Object", ""), reason: e.message });
          continue;
        }
        // A missing Property means an object relationship (Task, Category, Link), never Value.
        bindings.push({
          source: { path: target, property: attr(ref, "Property", "") },
          destination: { path, property: prop },
          reference: attr(ref, "Object"),
          attributes: sortAttributes([...ref.attrs]),
        });
      }
    }
    objects.push({ path, type: attr(node, "TYPE", ""), document: id, description: attr(node, "DESCR", ""), properties });
    for (const child of elements(node, "OI")) walk(child, path);
  };
  const top = elements(exported[0], "OI");
  for (const node of top) walk(node, base);
  const roots = top.map((n) => [...base, attr(n, "NAME")]);
  return {
    id,
    name,
    digest,
    server,
    location: base,
    version,
    runtime,
    exportMode,
    objects,
    bindings,
    unresolved,
    types: readTypes(root),
    roots,
  };
}

/** Decode and parse export bytes (see readExportText). */
export function readExport(bytes, meta) {
  return readExportText(decodeXml(bytes).text, meta);
}
