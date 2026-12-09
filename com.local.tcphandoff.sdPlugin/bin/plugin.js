// TCP Handoff - Stream Deck plugin
// Dial: rotate to pick a TCP, press to type it.
// Key ("HO"): types whatever TCP the dial has selected.
// Key ("PO"): types the selected TCP followed by "*" (point out).
"use strict";
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");

const arg = (name) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; };
const port = arg("-port");
const pluginUUID = arg("-pluginUUID");
const registerEvent = arg("-registerEvent");

const TYPER = path.join(__dirname, "typer.exe");
const LOG = path.join(__dirname, "..", "tcphandoff.log");
const log = (m) => { try { fs.appendFileSync(LOG, `${new Date().toISOString()} ${m}\n`); } catch {} };

const DIAL = "com.local.tcphandoff.dial";
const KEY = "com.local.tcphandoff.key";
const PO = "com.local.tcphandoff.po";
const KEY_HEADERS = { [KEY]: "HO", [PO]: "PO" }; // keypad actions and the label drawn on them
const SUFFIX = { [PO]: "*" };                   // extra text typed after the TCP

const DEFAULTS = { tcps: "C25\n6G\n5W", index: 0, resetAfter: false, delay: 10 };
let settings = { ...DEFAULTS };
const contexts = new Map(); // context -> action uuid

// "Getty=6G" -> { label: "Getty", text: "6G" };  "6G" -> { label: "6G", text: "6G" }
function entries() {
  return String(settings.tcps || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const eq = l.indexOf("=");
      return eq > 0 ? { label: l.slice(0, eq).trim(), text: l.slice(eq + 1).trim() } : { label: l, text: l };
    });
}

function current() {
  const list = entries();
  if (!list.length) return null;
  const i = ((settings.index % list.length) + list.length) % list.length;
  return { list, i, entry: list[i] };
}

let ws;
const send = (o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

let saveTimer;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => send({ event: "setGlobalSettings", context: pluginUUID, payload: settings }), 750);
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

function render() {
  const c = current();
  for (const [context, action] of contexts) {
    if (action === DIAL) {
      if (!c) { send({ event: "setFeedback", context, payload: { value: "—", hint: "add TCPs in settings" } }); continue; }
      const n = c.list.length;
      const prev = c.list[(c.i - 1 + n) % n].label;
      const next = c.list[(c.i + 1) % n].label;
      send({
        event: "setFeedback",
        context,
        payload: {
          title: "HANDOFF TO",
          value: c.entry.label,
          hint: n > 2 ? `‹ ${prev}      ${next} ›` : n === 2 ? `‹ ${next} ›` : "",
          pos: `${c.i + 1}/${n}`,
        },
      });
    } else if (KEY_HEADERS[action]) {
      const label = c ? c.entry.label + (SUFFIX[action] || "") : "—";
      send({ event: "setImage", context, payload: { image: keySvg(KEY_HEADERS[action], label), target: 0 } });
    }
  }
}

function handoff(context, suffix = "") {
  const c = current();
  if (!c) { send({ event: "showAlert", context }); return; }
  execFile(TYPER, [c.entry.text + suffix,String(settings.delay ?? 10)], { windowsHide: true }, (err) => {
    if (err) { log(`typer failed: ${err.message}`); send({ event: "showAlert", context }); }
  });
  if (settings.resetAfter && settings.index !== 0) {
    settings.index = 0;
    saveSoon();
    render();
  }
}

function onMessage(msg) {
  const { event, action, context, payload } = msg;
  switch (event) {
    case "willAppear":
      contexts.set(context, action);
      render();
      break;
    case "willDisappear":
      contexts.delete(context);
      break;
    case "dialRotate": {
      const c = current();
      if (!c) break;
      settings.index = ((c.i + payload.ticks) % c.list.length + c.list.length) % c.list.length;
      render();
      saveSoon();
      break;
    }
    case "dialDown":
    case "keyDown":
      handoff(context, SUFFIX[action] || "");
      break;
    case "touchTap":
      // Tap the strip to jump back to the first TCP in the list.
      settings.index = 0;
      render();
      saveSoon();
      break;
    case "didReceiveGlobalSettings":
      settings = { ...DEFAULTS, ...(payload && payload.settings) };
      render();
      break;
    case "sendToPlugin":
      // From the settings panel: update the list / options, keep the current selection if possible.
      if (payload && typeof payload === "object") {
        const before = current();
        settings = { ...settings, ...payload };
        if (before) {
          const j = entries().findIndex((e) => e.label === before.entry.label);
          settings.index = j >= 0 ? j : 0;
        }
        send({ event: "setGlobalSettings", context: pluginUUID, payload: settings });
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

if (typeof WebSocket === "undefined") log("This Node.js has no built-in WebSocket; need Node 22+.");
else connect();
