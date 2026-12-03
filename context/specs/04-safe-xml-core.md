# Unit 04: Safe XML core

## Goal

A strict, dependency-free XML scanner in `src/core/xml.js` that turns EBO export bytes into a tree with exact character offsets for every element, refuses DTD/entity declarations, and runs identically in the browser and Node. Plus `src/core/hash.js` (SHA-256 hex via Web Crypto).

## Design

No UI. Pure functions. Errors are `Error` with a message naming the problem (`XML exceeds structural limits`, `DTD/entity declarations are unsupported`, `Malformed XML at line N`).

## Implementation

### Decoding

- `decodeXml(bytes)` → `{ text, bom, encoding }`. UTF-8 (with or without BOM) decoded with a fatal decoder; UTF-16 LE/BE detected by BOM and decoded (read-only use). Size limit 32 MB checked on bytes.

### Scanner

- `parseXml(text, { maxNodes = 250000, maxDepth = 128 })` → root element node.
- Node shape: `{ tag, attrs: Map, children: [], start, openEnd, closeStart, end, selfClosing, parent }` for elements; `{ type: 'text'|'comment'|'pi'|'cdata', value }` for other children. Offsets are indices into `text`.
- Supports: XML declaration, comments, processing instructions, CDATA, elements with `'`/`"` attributes, character references, the five predefined entities.
- Refuses: `<!DOCTYPE`, `<!ENTITY`, any other named entity, mismatched/unclosed tags, duplicate attributes, content after the root, > maxNodes elements, depth > maxDepth.
- Helpers: `children(node, tag)`, `child(node, tag)`, `attr(node, name, fallback)`.

### Signature

- `signature(node)` → a canonical string of the tree (tag, sorted attributes, text, comments, PIs, child order) used by the patcher's preservation audit.

### Hash

- `sha256Hex(bytes)` using `globalThis.crypto.subtle`.

## Dependencies

None.

## Verify when done

- [ ] Parses a sample ObjectSet; offsets slice back to the exact opening/closing tags.
- [ ] Rejects DOCTYPE, ENTITY, unknown entity, unclosed tag, duplicate attribute, too deep, too many nodes.
- [ ] Decodes UTF-8 with and without BOM and UTF-16 with BOM; invalid UTF-8 is refused.
- [ ] `signature` differs when a comment, attribute, text or order changes.
- [ ] `npm run check` passes.
