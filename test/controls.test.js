"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { knobNumber, buttonKind, buttonSource, longPressMs, Presses } = require("../com.ryanstalets.crcmacros.sdPlugin/bin/controls");

test("knob number: the dial's setting, else its position (leftmost = 1)", () => {
  assert.equal(knobNumber({}, { column: 0, row: 0 }), 1);
  assert.equal(knobNumber({ knob: "" }, { column: 3, row: 0 }), 4);
  assert.equal(knobNumber({ knob: "6" }, { column: 0, row: 0 }), 6);
  assert.equal(knobNumber({ knob: "99" }, { column: 1, row: 0 }), 2); // out of range: position
});

test("HO/PO button: HO unless set to PO", () => {
  assert.equal(buttonKind({}), "HO");
  assert.equal(buttonKind({ kind: "PO" }), "PO");
  assert.equal(buttonKind({ kind: "junk" }), "HO");
});

test("HO/PO button: own selection by default, or a knob", () => {
  assert.deepEqual(buttonSource("ctx1", {}), { id: "key:ctx1", own: true });
  assert.deepEqual(buttonSource("ctx1", { link: "own" }), { id: "key:ctx1", own: true });
  assert.deepEqual(buttonSource("ctx1", { link: "4" }), { id: "knob:4", own: false, knob: 4 });
  assert.deepEqual(buttonSource("ctx2", { link: "4" }).id, "knob:4"); // two buttons on knob 4 share it
});

test("long press defaults to 200 ms and is kept within reason", () => {
  assert.equal(longPressMs({}), 200);
  assert.equal(longPressMs({ longPress: "350" }), 350);
  assert.equal(longPressMs({ longPress: 1 }), 50);
  assert.equal(longPressMs({ longPress: 99999 }), 3000);
});

function fakeTimers() {
  let now = 0, id = 0;
  const timers = new Map();
  return {
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id; },
    clearTimeout: (t) => timers.delete(t),
    advance(ms) {
      now += ms;
      for (const [t, { fn, at }] of [...timers]) if (at <= now) { timers.delete(t); fn(); }
    },
  };
}

test("short press: released before the threshold, long callback never runs", () => {
  const clock = fakeTimers();
  const p = new Presses(clock);
  let longs = 0;
  p.down("a", 200, () => longs++);
  clock.advance(150);
  assert.equal(p.up("a"), "short");
  clock.advance(500);
  assert.equal(longs, 0);
});

test("long press fires once at the threshold, while still held", () => {
  const clock = fakeTimers();
  const p = new Presses(clock);
  let longs = 0;
  p.down("a", 200, () => longs++);
  clock.advance(200);
  assert.equal(longs, 1);       // fired without letting go
  clock.advance(1000);
  assert.equal(longs, 1);
  assert.equal(p.up("a"), "long");
});

test("presses on different controls are independent; stray ups are ignored", () => {
  const clock = fakeTimers();
  const p = new Presses(clock);
  const fired = [];
  p.down("a", 200, () => fired.push("a"));
  clock.advance(100);
  p.down("b", 200, () => fired.push("b"));
  clock.advance(100);
  assert.deepEqual(fired, ["a"]);
  assert.equal(p.up("b"), "short");
  assert.equal(p.up("a"), "long");
  assert.equal(p.up("c"), null);
  p.down("d", 200, () => fired.push("d"));
  p.cancel("d");
  clock.advance(500);
  assert.deepEqual(fired, ["a"]);
});
