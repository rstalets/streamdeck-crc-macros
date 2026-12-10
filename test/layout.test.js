// Stream Deck rules for dial (touch strip) layouts, learned the hard way:
// - elements on the same zOrder must not overlap, or Stream Deck rejects the whole layout;
// - without a full-size background element, the hardware strip keeps stale pixels when the
//   dial is moved to another slot (Elgato's own layouts all start with a full-size background).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const PLUGIN = path.join(__dirname, "..", "com.local.tcphandoff.sdPlugin");
const layout = require(path.join(PLUGIN, "layouts", "strip.json"));
const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN, "manifest.json"), "utf8"));

test("layout elements stay inside 200x100", () => {
  for (const { key, rect: [x, y, w, h] } of layout.items) {
    assert.ok(x >= 0 && y >= 0 && x + w <= 200 && y + h <= 100, `${key} is outside the strip`);
  }
});

test("elements on the same zOrder never overlap", () => {
  const items = layout.items;
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if ((items[i].zOrder ?? 0) !== (items[j].zOrder ?? 0)) continue;
      const [ax, ay, aw, ah] = items[i].rect;
      const [bx, by, bw, bh] = items[j].rect;
      const overlap = ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
      assert.ok(!overlap, `${items[i].key} overlaps ${items[j].key}`);
    }
  }
});

test("a full-size background sits under everything", () => {
  const bg = layout.items[0];
  assert.equal(bg.type, "pixmap");
  assert.deepEqual(bg.rect, [0, 0, 200, 100]);
  for (const it of layout.items.slice(1)) assert.ok((it.zOrder ?? 0) > (bg.zOrder ?? 0), `${it.key} must be above the background`);
  assert.ok(fs.existsSync(path.join(PLUGIN, bg.value)), `${bg.value} is missing`);
});

test("manifest points at this layout, and every key the plugin sends exists", () => {
  const dial = manifest.Actions.find((a) => a.UUID.endsWith(".dial"));
  assert.equal(dial.Encoder.layout, "layouts/strip.json");
  const keys = new Set(layout.items.map((i) => i.key));
  for (const k of ["title", "pos", "value", "sub", "hint"]) assert.ok(keys.has(k), k);
});
