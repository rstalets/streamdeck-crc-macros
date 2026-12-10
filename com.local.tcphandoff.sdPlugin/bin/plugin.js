// TCP Handoff - Stream Deck plugin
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

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const port = arg("-port");
const pluginUUID = arg("-pluginUUID");
const registerEvent = arg("-registerEvent");

const TYPER = path.join(__dirname, "typer.exe");
const LOG = path.join(__dirname, "..", "tcphandoff.log");
const log = (m) => {
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 512 * 1024) fs.renameSync(LOG, LOG + ".old");
    fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`);
  } catch {}
};

const DIAL = "com.local.tcphandoff.dial";
const KEY = "com.local.tcphandoff.key";
const PO = "com.local.tcphandoff.po";
const KEY_HEADERS = { [KEY]: "HO", [PO]: "PO" }; // keypad actions and the label drawn on them
const SUFFIX = { [PO]: "*" };                   // extra text typed after the TCP
const TICK_MS = 5000;

const engine = new Engine({ crc, log });
const contexts = new Map(); // context -> action uuid (visible actions only)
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

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function keySvg(header, label) {
  const size = label.length <= 3 ? 52 : label.length <= 5 ? 36 : 24;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" rx="16" fill="#10233f"/>
<text x="72" y="34" font-family="Segoe UI, Arial" font-size="24" font-weight="700" fill="#7fb2ff" text-anchor="middle">${esc(header)}</text>
<text x="72" y="${92 + size / 4}" font-family="Consolas, Segoe UI, Arial" font-size="${size}" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(label)}</text>
</svg>`;
  return "data:image/svg+xml;charset=utf8," + encodeURIComponent(svg);
}

function sendIfChanged(context, msg) {
  const j = JSON.stringify(msg);
  if (lastSent.get(context) === j) return;
  lastSent.set(context, j);
  send(msg);
}

function render() {
  const c = engine.current();
  const flash = engine.flashText();
  for (const [context, action] of contexts) {
    if (action === DIAL) {
      let payload;
      if (!c) {
        payload = { title: flash || engine.status, pos: "", value: "—", sub: engine.source === "auto" ? "no TCPs online" : "add TCPs in settings", hint: "" };
      } else {
        const n = c.list.length;
        const prev = c.list[(c.i - 1 + n) % n].label;
        const next = c.list[(c.i + 1) % n].label;
        payload = {
          title: flash || engine.status,
          pos: `${c.i + 1}/${n}`,
          value: c.entry.label,
          sub: c.entry.sub || "",
          hint: n > 2 ? `‹ ${prev}      ${next} ›` : n === 2 ? `‹ ${next} ›` : "",
        };
      }
      sendIfChanged(context, { event: "setFeedback", context, payload });
    } else if (KEY_HEADERS[action]) {
      const label = c ? c.entry.label + (SUFFIX[action] || "") : "—";
      sendIfChanged(context, { event: "setImage", context, payload: { image: keySvg(KEY_HEADERS[action], label), target: 0 } });
    }
  }
  if (piContext) {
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

function handoff(context, suffix = "") {
  const c = engine.current();
  if (!c) { send({ event: "showAlert", context }); return; }
  execFile(TYPER, [c.entry.text + suffix, String(engine.settings.delay ?? 10)], { windowsHide: true }, (err) => {
    if (err) { log(`typer failed: ${err.message}`); send({ event: "showAlert", context }); }
  });
  if (engine.settings.resetAfter && c.i !== 0) {
    engine.selectFirst();
    saveSoon();
    render();
  }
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
      lastSent.delete(context);
      // Coming back from another profile/page: show what we have, then refresh if stale.
      render();
      // Stream Deck can drop the first update to a freshly placed/moved dial on the device
      // (the app shows it, the hardware strip doesn't), so send it again once it's settled.
      for (const ms of [400, 1500]) setTimeout(() => { if (contexts.has(context)) { lastSent.delete(context); render(); } }, ms);
      if (Date.now() - engine.lastRefreshAt > FEED_EVERY_MS) refresh(true);
      break;
    case "willDisappear":
      // Best effort only: Stream Deck mostly ignores this. What actually stops stale copies
      // on the hardware strip after a move is the full-size background in layouts/strip.json.
      if (contexts.get(context) === DIAL) send({ event: "setFeedback", context, payload: { title: "", pos: "", value: "", sub: "", hint: "" } });
      contexts.delete(context);
      lastSent.delete(context);
      break;
    case "dialRotate":
      engine.rotate(payload.ticks);
      engine.flash = null;
      render();
      saveSoon();
      break;
    case "dialDown":
    case "keyDown":
      handoff(context, SUFFIX[action] || "");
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
