// Stream Deck rules for dial (touch strip) layouts, learned the hard way on the hardware:
// - elements on the same zOrder must not overlap, or Stream Deck rejects the whole layout;
// - without a full-size background, the strip kept stale pixels after the dial was moved;
// - with separate text elements, the strip sometimes redrew only some of them.
// So the layout is a single full-size image ("canvas") that the plugin redraws in one piece.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const PLUGIN = path.join(__dirname, "..", "com.ryanstalets.crcmacros.sdPlugin");
const layout = require(path.join(PLUGIN, "layouts", "strip.json"));
const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN, "manifest.json"), "utf8"));
const { stripImage, keyImage, fit } = require(path.join(PLUGIN, "bin", "render.js"));

const svgOf = (dataUrl) => {
  assert.match(dataUrl, /^data:image\/svg\+xml;base64,/);
  return Buffer.from(dataUrl.split(",")[1], "base64").toString("utf8");
};

test("layout is one full-size image with a default picture", () => {
  assert.equal(layout.items.length, 1);
  const [canvas] = layout.items;
  assert.equal(canvas.key, "canvas");
  assert.equal(canvas.type, "pixmap");
  assert.deepEqual(canvas.rect, [0, 0, 200, 100]);
  assert.ok(fs.existsSync(path.join(PLUGIN, canvas.value)), `${canvas.value} is missing`);
});

test("manifest Version stays the 0.0.0.0 placeholder (build.ps1 stamps the packaged copy)", () => {
  const raw = fs.readFileSync(path.join(PLUGIN, "manifest.json"), "utf8");
  assert.equal(manifest.Version, "0.0.0.0");
  assert.equal(raw.split('"Version": "0.0.0.0"').length - 1, 1, 'build.ps1 needs exactly one literal "Version": "0.0.0.0"');
  assert.notEqual(raw.charCodeAt(0), 0xfeff, "manifest.json must not start with a BOM");
});

test("manifest points at this layout", () => {
  const dial = manifest.Actions.find((a) => a.UUID.endsWith(".dial"));
  assert.equal(dial.Encoder.layout, "layouts/strip.json");
});

test("strip image contains every line and covers the whole strip", () => {
  const svg = svgOf(stripImage({ status: "TEST · SBA_TWR", pos: "1/1", value: "1H", sub: "Harbor", hint: "" }));
  assert.match(svg, /width="200" height="100"/);
  assert.match(svg, /<rect width="200" height="100"/); // background painted edge to edge
  for (const t of ["TEST · SBA_TWR", "1/1", ">1H<", "Harbor"]) assert.ok(svg.includes(t), t);
});

test("empty state: dash and 'no TCPs online', no leftovers", () => {
  const svg = svgOf(stripImage({ status: "TEST · SAN_TWR", value: "—", sub: "no TCPs online" }));
  assert.ok(svg.includes(">—<"));
  assert.ok(svg.includes("no TCPs online"));
});

test("text is escaped and long text is shortened", () => {
  const svg = svgOf(stripImage({ status: "<b>&\"x\"", value: "1H", sub: "A".repeat(60) }));
  assert.ok(svg.includes("&lt;b&gt;&amp;&quot;x&quot;"));
  assert.ok(!svg.includes("A".repeat(29)));
  assert.equal(fit("Consolidated (Getty) West Area", 10), "Consolida…");
});

test("Type in STARS key: one or two lines of white text on HO/PO navy", () => {
  const { textKeyImage } = require(path.join(PLUGIN, "bin", "render.js"));
  const two = svgOf(textKeyImage("RUN\nDOWN"));
  assert.ok(two.includes(">RUN<") && two.includes(">DOWN<"));
  assert.ok(two.includes('fill="#10233f"')); // same navy as HO/PO
  assert.ok(svgOf(textKeyImage("*T")).includes(">*T<"));
});

test("key image shows header and TCP", () => {
  const svg = svgOf(keyImage("PO", "5W*"));
  assert.ok(svg.includes(">PO<") && svg.includes(">5W*<"));
});

test("closed TCP: key says CLOSED and blinks red; strip panel blinks red", () => {
  const steady = svgOf(keyImage("HO", "6G", { closed: true, blink: false }));
  const lit = svgOf(keyImage("HO", "6G", { closed: true, blink: true }));
  assert.ok(steady.includes(">CLOSED<") && steady.includes(">6G<") && !steady.includes(">HO<"));
  assert.ok(steady.includes('fill="#10233f"') && lit.includes('fill="#a31f1f"'));
  assert.ok(!svgOf(keyImage("HO", "6G")).includes("#a31f1f")); // open TCPs never blink
  const strip = (blink) => svgOf(stripImage({ status: "AUTO · SAN_TWR", value: "6G", sub: "CLOSED · turn to pick", closed: true, blink }));
  assert.ok(strip(true).includes('fill="#a31f1f"') && !strip(false).includes('fill="#a31f1f"'));
  assert.ok(strip(false).includes("CLOSED · turn to pick"));
});
