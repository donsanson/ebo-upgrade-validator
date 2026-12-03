import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeXml, parseXml, elements, attr, signature } from "../src/core/xml.js";
import { sha256Hex } from "../src/core/hash.js";

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<!--keep--><ObjectSet Version="7.1.2.171">
  <ExportedObjects>
    <OI NAME="A &amp; B" TYPE="server.point.AV"><PI Name="Value" Unit="0x60001"/></OI>
    <OI NAME='C' TYPE="x"><?app keep?><![CDATA[raw <text>]]></OI>
  </ExportedObjects>
</ObjectSet>`;

test("parses elements, attributes, entities and keeps exact offsets", () => {
  const root = parseXml(SAMPLE);
  assert.equal(root.tag, "ObjectSet");
  const [a, c] = elements(elements(root, "ExportedObjects")[0], "OI");
  assert.equal(attr(a, "NAME"), "A & B");
  assert.equal(SAMPLE.slice(a.start, a.openEnd), '<OI NAME="A &amp; B" TYPE="server.point.AV">');
  assert.equal(SAMPLE.slice(a.closeStart, a.end), "</OI>");
  const pi = elements(a, "PI")[0];
  assert.ok(pi.selfClosing);
  assert.equal(SAMPLE.slice(pi.openEnd - 2, pi.openEnd), "/>");
  assert.deepEqual(
    c.children.map((x) => x.type),
    ["pi", "cdata"],
  );
});

test("refuses DTDs, entities and malformed or oversized documents", () => {
  const bad = {
    doctype: '<!DOCTYPE x [<!ENTITY e "x">]><x>&e;</x>',
    entity: "<x>&nbsp;</x>",
    bareAmp: '<x a="1 & 2"/>',
    unclosed: "<x><y></x>",
    duplicate: '<x a="1" a="2"/>',
    trailing: "<x/><y/>",
  };
  for (const [name, xml] of Object.entries(bad)) assert.throws(() => parseXml(xml), Error, name);
  assert.throws(() => parseXml("<a><b><c/></b></a>", { maxDepth: 1 }), /structural limits/);
  assert.throws(() => parseXml("<a><b/><b/></a>", { maxNodes: 2 }), /structural limits/);
});

test("decodes UTF-8 with and without BOM and UTF-16, refuses invalid UTF-8", () => {
  const plain = new TextEncoder().encode("<x/>");
  assert.deepEqual(decodeXml(plain), { text: "<x/>", bom: false, encoding: "utf-8" });
  assert.equal(decodeXml(new Uint8Array([0xef, 0xbb, 0xbf, ...plain])).bom, true);
  const utf16 = new Uint8Array([0xff, 0xfe, 0x3c, 0, 0x78, 0, 0x2f, 0, 0x3e, 0]);
  assert.equal(decodeXml(utf16).text, "<x/>");
  assert.throws(() => decodeXml(new Uint8Array([0x3c, 0xff, 0x3e])), /UTF-8/);
});

test("signature detects every content change but not self-closing vs empty", () => {
  const sig = (x) => signature(parseXml(x));
  const base = sig('<a x="1"><!--c--><?p q?><b/>t</a>');
  assert.equal(sig('<a x="1"><!--c--><?p q?><b></b>t</a>'), base);
  for (const changed of [
    '<a x="2"><!--c--><?p q?><b/>t</a>',
    '<a x="1"><!--d--><?p q?><b/>t</a>',
    '<a x="1"><?p q?><!--c--><b/>t</a>',
    '<a x="1"><!--c--><?p q?><b/>u</a>',
  ])
    assert.notEqual(sig(changed), base, changed);
});

test("sha256Hex", async () => {
  assert.equal(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});
