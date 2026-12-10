// CRC Macros - Stream Deck plugin (com.ryanstalets.crcmacros)
// Dial: rotate to pick a TCP, press to type it, tap the strip to go back to the first.
// Key ("HO"): types whatever TCP the dial has selected.
// Key ("PO"): types the selected TCP followed by "*" (point out).
// In Auto mode the list comes from CRC (where you are) + the vNAS live feed (who's on).
"use strict";
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const crc = require("./crc");
const { Engine, FEED_EVERY_MS } = require("./engine");
const { keyImage, stripImage, textKeyImage } = require("./render");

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
const KEY = "com.ryanstalets.crcmacros.key";
const PO = "com.ryanstalets.crcmacros.po";
const TYPE = "com.ryanstalets.crcmacros.type";      // "Type in STARS": fixed text per key (e.g. *T, {SHIFT+F3})
const TYPE_HERE = "com.ryanstalets.crcmacros.typehere"; // "Type in Current Window": same, but no STARS focus
const FIXED_TEXT = new Set([TYPE, TYPE_HERE]);     // keys with their own text setting
const KEY_HEADERS = { [KEY]: "HO", [PO]: "PO" }; // keypad actions and the label drawn on them
const SUFFIX = { [PO]: "*" };                   // extra text typed after the TCP
const TICK_MS = 5000;

const engine = new Engine({ crc, log });
const contexts = new Map(); // context -> action uuid (visible actions only)
const keySettings = new Map(); // context -> { text, label } for "Type in STARS" keys
const lastSent = new Map(); // context -> last payload JSON (skip duplicate redraws)
let piContext = null;       // context whose settings panel is open
let piAction = null;

let ws;
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

let saveTimer;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => send({ event: "setGlobalSettings", context: pluginUUID, payload: engine.settings }), 750);
}

/** What the strip should show right now (pure data; drawn by render.stripImage). */
function stripState() {
  const c = engine.current();
  const flash = engine.flashText();
  const status = flash || engine.status;
  if (!c) {
    return { status, flash: !!flash, pos: "", value: "—", sub: engine.source === "auto" ? "no TCPs online" : "add TCPs in settings", hint: "" };
  }
  const n = c.list.length;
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
  const c = engine.current();
  const strip = stripImage(stripState());
  for (const [context, action] of contexts) {
    if (action === DIAL) {
      // The whole strip is one image, so the hardware can never show half an update.
      sendIfChanged(context, { event: "setFeedback", context, payload: { canvas: strip } });
    } else if (KEY_HEADERS[action]) {
      const label = c ? c.entry.label + (SUFFIX[action] || "") : "—";
      sendIfChanged(context, { event: "setImage", context, payload: { image: keyImage(KEY_HEADERS[action], label), target: 0 } });
    } else if (FIXED_TEXT.has(action)) {
      const s = keySettings.get(context) || {};
      sendIfChanged(context, { event: "setImage", context, payload: { image: textKeyImage(s.label || s.text || "set text"), target: 0 } });
    }
  }
  if (piContext && !FIXED_TEXT.has(piAction)) {
    send({ event: "sendToPropertyInspector", action: piAction, context: piContext, payload: { status: engine.status, detail: engine.detail, source: engine.source } });
  }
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

function handoff(context, suffix = "") {
  const c = engine.current();
  if (!c) { send({ event: "showAlert", context }); return; }
  typeInCrc(context, c.entry.text + suffix, () => {
    if (engine.settings.resetAfter && c.i !== 0) {
      engine.selectFirst();
      saveSoon();
      render();
    }
  });
}

function onMessage(msg) {
  const { event, action, context, payload } = msg;
  if (event === "willAppear" || event === "willDisappear") {
    const co = payload?.coordinates;
    log(`${event} ${String(action).split(".").pop()} ${context.slice(0, 8)} @${co ? co.column + "," + co.row : "?"}`);
  }
  switch (event) {
    case "willAppear":
      contexts.set(context, action);
      if (FIXED_TEXT.has(action)) keySettings.set(context, payload?.settings || {});
      lastSent.delete(context);
      // Coming back from another profile/page: show what we have, then refresh if stale.
      render();
      // Stream Deck can drop the first update to a freshly placed/moved dial on the device
      // (the app shows it, the hardware strip doesn't), so send it again once it's settled.
      for (const ms of [400, 1500]) setTimeout(() => { if (contexts.has(context)) { lastSent.delete(context); render(); } }, ms);
      if (Date.now() - engine.lastRefreshAt > FEED_EVERY_MS) refresh(true);
      break;
    case "willDisappear":
      contexts.delete(context);
      keySettings.delete(context);
      lastSent.delete(context);
      break;
    case "didReceiveSettings":
      if (FIXED_TEXT.has(action)) {
        keySettings.set(context, payload?.settings || {});
        render();
      }
      break;
    case "dialRotate":
      engine.rotate(payload.ticks);
      engine.flash = null;
      render();
      saveSoon();
      break;
    case "dialDown":
    case "keyDown":
      if (FIXED_TEXT.has(action)) {
        const text = (keySettings.get(context) || {}).text || "";
        if (!text) send({ event: "showAlert", context });
        else typeInCrc(context, text, null, { focus: action === TYPE });
      } else {
        handoff(context, SUFFIX[action] || "");
      }
      break;
    case "touchTap":
      engine.selectFirst();
      render();
      saveSoon();
      break;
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
      if (payload && typeof payload === "object" && !payload.request) {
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

if (typeof WebSocket === "undefined") log("This Node.js has no built-in WebSocket; need Node 22+.");
else connect();
