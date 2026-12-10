// Stream Deck refuses a dial layout whose elements overlap or leave the 200x100 strip.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const layout = require("../com.local.tcphandoff.sdPlugin/layouts/strip.json");

test("dial layout: elements stay inside 200x100 and never overlap", () => {
  const items = layout.items;
  for (const { key, rect: [x, y, w, h] } of items) {
    assert.ok(x >= 0 && y >= 0 && x + w <= 200 && y + h <= 100, `${key} is outside the strip`);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const [ax, ay, aw, ah] = items[i].rect;
      const [bx, by, bw, bh] = items[j].rect;
      const overlap = ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
      assert.ok(!overlap, `${items[i].key} overlaps ${items[j].key}`);
    }
  }
});

test("every key the plugin sends exists in the layout", () => {
  const keys = new Set(layout.items.map((i) => i.key));
  for (const k of ["title", "pos", "value", "sub", "hint"]) assert.ok(keys.has(k), k);
});
