// CRC Macros - Stream Deck plugin (com.ryanstalets.crcmacros)
// Dial (knob): rotate to pick a TCP; press to type it (HO); hold to type it + "*" (PO);
//   tap the strip to go back to the first. Every knob keeps its own selection.
// HO/PO button: types its TCP (+ "*" for PO). It takes the TCP from a knob, or keeps
//   its own selection, which a long press steps to the next TCP (for decks without dials).
// In Auto mode the list comes from CRC (where you are) + the vNAS live feed (who's on).
"use strict";
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const crc = require("./crc");
const { Engine, FEED_EVERY_MS } = require("./engine");
const { keyImage, stripImage, textKeyImage } = require("./render");
const { MAX_KNOBS, knobId, ownId, knobNumber, buttonKind, buttonSource, longPressMs, Presses } = require("./controls");

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const port = arg("-port");
const pluginUUID = arg("-pluginUUID");
const registerEvent = arg("-registerEvent");

const TYPER = path.join(__dirname, "typer.exe");
const LOG = path.join(__dirname, "..", "crcmacros.log");
const log = (m) => {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 512 * 1024) fs.renameSync(LOG, LOG + ".old");
    fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`);
  } catch {}
};

const DIAL = "com.ryanstalets.crcmacros.dial";
const KEY = "com.ryanstalets.crcmacros.key";       // "HO/PO Button"
const TYPE = "com.ryanstalets.crcmacros.type";      // "Type in STARS": fixed text per key (e.g. *T, {SHIFT+F3})
const TYPE_HERE = "com.ryanstalets.crcmacros.typehere"; // "Type in Current Window": same, but no STARS focus
const FIXED_TEXT = new Set([TYPE, TYPE_HERE]);     // keys with their own text setting
const HOPO = new Set([KEY]);                       // HO/PO buttons
const SUFFIX = { HO: "", PO: "*" };                // typed after the TCP
const TICK_MS = 5000;
const BLINK_MS = 500;     // closed-TCP blink: half a second red, half a second navy

const engine = new Engine({ crc, log });
const presses = new Presses();
const contexts = new Map(); // context -> { action, settings, coordinates, multi } (visible actions only)
const lastSent = new Map(); // context -> last payload JSON (skip duplicate redraws)
let piContext = null;       // context whose settings panel is open
let piAction = null;
let blinkOn = false;        // phase of the closed-TCP blink

let ws;
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

let saveTimer;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => send({ event: "setGlobalSettings", context: pluginUUID, payload: engine.settings }), 750);
}

/** Knob numbers of the dials on the deck right now. */
function knobsOnDeck() {
  const out = new Set();
  for (const c of contexts.values()) if (c.action === DIAL) out.add(knobNumber(c.settings, c.coordinates));
  return [...out].sort((a, b) => a - b);
}

/** The selector id a dial or HO/PO button uses, plus whether it's a button with its own list. */
function selectorOf(context) {
  const c = contexts.get(context);
  if (!c) return null;
  if (c.action === DIAL) return { id: knobId(knobNumber(c.settings, c.coordinates)), own: false };
  if (HOPO.has(c.action)) return buttonSource(context, c.settings);
  return null;
}

/** Remember selector `id`'s current pick: knobs in the global settings, own lists on the button. */
function persist(id, context) {
  const cur = engine.current(id);
  if (!cur) return;
  if (id.startsWith("knob:")) {
    engine.settings.selections = { ...engine.settings.selections, [id]: cur.entry.label };
    saveSoon();
  } else {
    const c = contexts.get(context);
    if (!c) return;
    c.settings = { ...c.settings, selected: cur.entry.label };
    send({ event: "setSettings", context, payload: c.settings });
  }
}

/** What a dial's strip should show right now (pure data; drawn by render.stripImage). */
function stripState(id) {
  const c = engine.current(id);
  const flash = engine.flashText();
  const status = flash || engine.status;
  if (!c) {
    return { status, flash: !!flash, pos: "", value: "—", sub: engine.source === "auto" ? "no TCPs online" : "add TCPs in settings", hint: "" };
  }
  const n = c.list.length;
  if (c.closed) {
    // Stays on the closed TCP until you pick another; the hint shows where a turn goes.
    const prev = n ? c.list[(c.i - 1 + n) % n].label : "";
    const next = n ? c.list[c.i % n].label : "";
    return {
      status, flash: !!flash, pos: "", value: c.entry.label, closed: true, blink: blinkOn,
      sub: n ? "CLOSED · turn to pick" : "CLOSED · turn to clear",
      hint: !n ? "" : prev === next ? `‹ ${next} ›` : `‹ ${prev}      ${next} ›`,
    };
  }
  const prev = c.list[(c.i - 1 + n) % n].label;
  const next = c.list[(c.i + 1) % n].label;
  return {
    status, flash: !!flash,
    pos: `${c.i + 1}/${n}`,
    value: c.entry.label,
    sub: c.entry.sub || "",
    hint: n > 2 ? `‹ ${prev}      ${next} ›` : n === 2 ? `‹ ${next} ›` : "",
  };
}

function sendIfChanged(context, msg) {
  const j = JSON.stringify(msg);
  if (lastSent.get(context) === j) return;
  lastSent.set(context, j);
  send(msg);
}

function render() {
  const strips = new Map(); // selector id -> image (dials sharing a knob number share a picture)
  for (const [context, c] of contexts) {
    if (c.action === DIAL) {
      const { id } = selectorOf(context);
      if (!strips.has(id)) strips.set(id, stripImage(stripState(id)));
      // The whole strip is one image, so the hardware can never show half an update.
      sendIfChanged(context, { event: "setFeedback", context, payload: { canvas: strips.get(id) } });
    } else if (HOPO.has(c.action)) {
      const kind = buttonKind(c.settings);
      const cur = engine.current(selectorOf(context).id);
      const label = cur ? cur.entry.label + SUFFIX[kind] : "—";
      const image = keyImage(kind, label, { closed: !!cur?.closed, blink: blinkOn });
      sendIfChanged(context, { event: "setImage", context, payload: { image, target: 0 } });
    } else if (FIXED_TEXT.has(c.action)) {
      const s = c.settings || {};
      sendIfChanged(context, { event: "setImage", context, payload: { image: textKeyImage(s.label || s.text || "set text"), target: 0 } });
    }
  }
  if (piContext && !FIXED_TEXT.has(piAction)) sendToPi();
}

/** Status for the open settings panel, plus what each knob and this action are set to. */
function sendToPi() {
  const c = contexts.get(piContext);
  const knobs = {};
  for (const n of knobsOnDeck()) {
    const cur = engine.current(knobId(n));
    knobs[n] = cur ? cur.entry.label + (cur.closed ? ", closed" : "") : "—";
  }
  const self = {};
  if (c?.action === DIAL) {
    self.position = (c.coordinates?.column ?? 0) + 1;
    self.knob = knobNumber(c.settings, c.coordinates);
  } else if (c && HOPO.has(c.action)) {
    const src = selectorOf(piContext);
    self.kind = buttonKind(c.settings);
    self.source = src.own ? "own" : `knob ${src.knob}`;
  }
  send({
    event: "sendToPropertyInspector", action: piAction, context: piContext,
    payload: { status: engine.status, detail: engine.detail, source: engine.source, knobs, self, maxKnobs: MAX_KNOBS },
  });
}

let refreshing = null;
function refresh(force = false) {
  if (refreshing) return refreshing;
  refreshing = engine
    .refresh({ force })
    .catch((e) => log(`refresh error: ${e.stack || e}`))
    .finally(() => { refreshing = null; render(); });
  return refreshing;
}

/** Focus the CRC window (per the focusTitle setting; skipped with focus:false), then type `text`. Calls onDone() on success. */
function typeInCrc(context, text, onDone, { focus = true } = {}) {
  const focusTitle = focus ? String(engine.settings.focusTitle ?? "").trim() : "";
  execFile(TYPER, [text, String(engine.settings.delay ?? 10), focusTitle], { windowsHide: true }, (err) => {
    if (err) {
      // typer.exe exit codes: 2 = no matching CRC window, 3 = couldn't bring it to the front.
      // In both cases it typed nothing, so keystrokes never land in another app.
      const why = err.code === 2 ? `NO CRC ${focusTitle.toUpperCase()} WINDOW` : err.code === 3 ? "CAN'T FOCUS CRC" : "TYPING FAILED";
      log(`typer: ${why} (${err.message.split("\n")[0]})`);
      engine.flash = { text: why, until: Date.now() + 6000 };
      send({ event: "showAlert", context });
      render();
      return;
    }
    if (onDone) onDone();
  });
}

/** Type selector `id`'s TCP followed by `suffix`. */
function handoff(context, id, suffix) {
  const c = engine.current(id);
  // A closed TCP is never typed, and nothing else is typed in its place: pick another first.
  if (!c || c.closed) {
    if (c) log(`not typed: ${c.entry.label} has closed`);
    send({ event: "showAlert", context });
    return;
  }
  typeInCrc(context, c.entry.text + suffix, () => {
    if (engine.settings.resetAfter && c.i !== 0) {
      engine.selectFirst(id);
      persist(id, context);
      render();
    }
  });
}

/** Long press on a button with its own list: step to the next TCP. */
function cycle(context, id) {
  // Nothing online: a long press on a closed TCP clears it (stops the blink); otherwise there's nothing to step to.
  if (!engine.list.length && !engine.current(id)?.closed) { send({ event: "showAlert", context }); return; }
  engine.rotate(id, 1);
  engine.flash = null;
  persist(id, context);
  render();
}

function onMessage(msg) {
  const { event, action, context, payload } = msg;
  if (event === "willAppear" || event === "willDisappear") {
    const co = payload?.coordinates;
    log(`${event} ${String(action).split(".").pop()} ${context.slice(0, 8)} @${co ? co.column + "," + co.row : "?"}`);
  }
  switch (event) {
    case "willAppear": {
      const settings = payload?.settings || {};
      contexts.set(context, { action, settings, coordinates: payload?.coordinates, multi: !!payload?.isInMultiAction });
      if (HOPO.has(action) && settings.selected) engine.restore(ownId(context), settings.selected);
      lastSent.delete(context);
      // Coming back from another profile/page: show what we have, then refresh if stale.
      render();
      // Stream Deck can drop the first update to a freshly placed/moved dial on the device
      // (the app shows it, the hardware strip doesn't), so send it again once it's settled.
      for (const ms of [400, 1500]) setTimeout(() => { if (contexts.has(context)) { lastSent.delete(context); render(); } }, ms);
      if (Date.now() - engine.lastRefreshAt > FEED_EVERY_MS) refresh(true);
      break;
    }
    case "willDisappear":
      contexts.delete(context);
      lastSent.delete(context);
      presses.cancel(context);
      // The button's selection stays in the engine, so a TCP that closes while it's on another
      // page still shows as closed when it comes back.
      break;
    case "didReceiveSettings": {
      const c = contexts.get(context);
      if (c) {
        c.settings = payload?.settings || {};
        render();
      }
      break;
    }
    case "dialRotate": {
      const sel = selectorOf(context);
      if (!sel) break;
      engine.rotate(sel.id, payload.ticks);
      engine.flash = null;
      persist(sel.id, context);
      render();
      break;
    }
    case "dialDown": {
      const sel = selectorOf(context);
      if (sel) presses.down(context, longPressMs(engine.settings), () => handoff(context, sel.id, SUFFIX.PO));
      break;
    }
    case "dialUp": {
      const sel = selectorOf(context);
      if (sel && presses.up(context) === "short") handoff(context, sel.id, SUFFIX.HO);
      break;
    }
    case "keyDown": {
      const c = contexts.get(context);
      if (FIXED_TEXT.has(action)) {
        const text = (c?.settings || {}).text || "";
        if (!text) send({ event: "showAlert", context });
        else typeInCrc(context, text, null, { focus: action === TYPE });
      } else if (HOPO.has(action)) {
        // Inside a Multi Action the button may never have had willAppear, so use the press's own settings.
        const settings = c?.settings || payload?.settings || {};
        const sel = buttonSource(context, settings);
        if (!c && settings.selected) engine.restore(sel.id, settings.selected);
        const suffix = SUFFIX[buttonKind(settings)];
        // Following a knob, or inside a Multi Action: type straight away.
        // Own TCP: wait to see whether it's a short press (type) or a long one (next TCP).
        if (!sel.own || c?.multi || payload?.isInMultiAction) handoff(context, sel.id, suffix);
        else presses.down(context, longPressMs(engine.settings), () => cycle(context, sel.id));
      }
      break;
    }
    case "keyUp": {
      if (HOPO.has(action) && presses.up(context) === "short") {
        const settings = contexts.get(context)?.settings || payload?.settings || {};
        handoff(context, buttonSource(context, settings).id, SUFFIX[buttonKind(settings)]);
      }
      break;
    }
    case "touchTap": {
      const sel = selectorOf(context);
      if (!sel) break;
      engine.selectFirst(sel.id);
      persist(sel.id, context);
      render();
      break;
    }
    case "didReceiveGlobalSettings":
      engine.setSettings((payload && payload.settings) || {});
      refresh(true);
      break;
    case "propertyInspectorDidAppear":
      piContext = context;
      piAction = action;
      render();
      break;
    case "propertyInspectorDidDisappear":
      if (piContext === context) piContext = null;
      break;
    case "sendToPlugin":
      if (payload && typeof payload === "object" && payload.actionSettings) {
        // This action's own settings (knob number, HO/PO, where its TCP comes from).
        // The plugin is the only writer, so a save of the button's own selection can't be lost.
        const c = contexts.get(context);
        if (c) {
          c.settings = { ...c.settings, ...payload.actionSettings };
          send({ event: "setSettings", context, payload: c.settings });
          render();
        }
      } else if (payload && typeof payload === "object" && !payload.request) {
        engine.setSettings({ ...engine.settings, ...payload });
        send({ event: "setGlobalSettings", context: pluginUUID, payload: engine.settings });
        refresh(true);
      } else {
        render();
      }
      break;
  }
}

function connect() {
  ws = new WebSocket(`ws://127.0.0.1:${port}`);
  ws.onopen = () => {
    send({ event: registerEvent, uuid: pluginUUID });
    send({ event: "getGlobalSettings", context: pluginUUID });
  };
  ws.onmessage = (e) => {
    try { onMessage(JSON.parse(e.data)); } catch (err) { log(`message error: ${err.stack}`); }
  };
  ws.onclose = () => process.exit(0);
  ws.onerror = (e) => log(`ws error: ${e.message || e}`);
}

// Only does work while one of our actions is on screen.
// Every 30 s, redraw everything even if unchanged, in case the device missed an update.
let ticks = 0;
setInterval(() => {
  if (!contexts.size) return;
  if (++ticks % 6 === 0) lastSent.clear();
  refresh(false);
}, TICK_MS);

// Blink any key or strip whose selected TCP has closed, until a new one is picked.
// Only the closed ones change, so sendIfChanged keeps the rest of the deck quiet.
setInterval(() => {
  let anyClosed = false;
  for (const context of contexts.keys()) {
    const sel = selectorOf(context);
    if (sel && engine.current(sel.id)?.closed) { anyClosed = true; break; }
  }
  if (!anyClosed && !blinkOn) return;
  blinkOn = anyClosed && !blinkOn;
  render();
}, BLINK_MS);

if (typeof WebSocket === "undefined") log("This Node.js has no built-in WebSocket; need Node 22+.");
else connect();
