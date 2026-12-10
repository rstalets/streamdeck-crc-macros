// Which selector each dial and HO/PO button uses, and short vs long presses.
// Pure (timers are injectable), so it's testable without Stream Deck.
"use strict";

const MAX_KNOBS = 8; // knob numbers 1-8: room for two Stream Deck + (or a + XL) on one PC

const knobId = (n) => `knob:${n}`;
const ownId = (context) => `key:${context}`;

/** A dial's knob number: its "knob" setting, else its position on the deck (leftmost = 1). */
function knobNumber(settings, coordinates) {
  const n = parseInt(settings?.knob, 10);
  if (n >= 1 && n <= MAX_KNOBS) return n;
  return (coordinates?.column ?? 0) + 1;
}

/** "HO" or "PO" (the button's "kind" setting; HO unless set to PO). */
function buttonKind(settings) {
  return settings?.kind === "PO" ? "PO" : "HO";
}

/**
 * Where an HO/PO button gets its TCP from. settings.link "1".."8" follows that knob;
 * anything else (the default) is the button's own selection, which a long press steps through.
 * @returns {{ id: string, own: boolean, knob?: number }}
 */
function buttonSource(context, settings) {
  const n = parseInt(settings?.link, 10);
  if (n >= 1 && n <= MAX_KNOBS) return { id: knobId(n), own: false, knob: n };
  return { id: ownId(context), own: true };
}

/** Clamp the long-press setting to something a thumb can do. */
function longPressMs(settings) {
  const ms = parseInt(settings?.longPress, 10);
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 50), 3000) : 200;
}

/**
 * Tells short presses from long ones. A long press fires as soon as the hold reaches `ms`
 * (so you feel it happen without letting go); up() then reports "long" and the caller does nothing.
 */
class Presses {
  constructor({ setTimeout: st = setTimeout, clearTimeout: ct = clearTimeout } = {}) {
    this.st = st;
    this.ct = ct;
    this.held = new Map(); // key -> { timer, long }
  }

  down(key, ms, onLong) {
    this.cancel(key);
    const p = { timer: null, long: false };
    p.timer = this.st(() => { p.timer = null; p.long = true; onLong(); }, ms);
    this.held.set(key, p);
  }

  /** "short", "long", or null if no press was being tracked. */
  up(key) {
    const p = this.held.get(key);
    if (!p) return null;
    this.held.delete(key);
    if (p.timer) this.ct(p.timer);
    return p.long ? "long" : "short";
  }

  cancel(key) {
    const p = this.held.get(key);
    if (p?.timer) this.ct(p.timer);
    this.held.delete(key);
  }
}

module.exports = { MAX_KNOBS, knobId, ownId, knobNumber, buttonKind, buttonSource, longPressMs, Presses };
