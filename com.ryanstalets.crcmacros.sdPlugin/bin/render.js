// Draws the key images and the touch strip as complete SVG images.
// The strip is one full-size picture on purpose: when it was sent as separate text
// fields, the Stream Deck + XL hardware sometimes redrew only some of them
// (e.g. a new TCP above the previous position name).
"use strict";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Shorten to `max` characters with an ellipsis (SVG text can't do this itself). */
function fit(s, max) {
  s = String(s ?? "");
  return s.length <= max ? s : s.slice(0, Math.max(0, max - 1)).trimEnd() + "…";
}

const toDataUrl = (svg) => "data:image/svg+xml;base64," + Buffer.from(svg, "utf8").toString("base64");

const NAVY = "#10233f";
const ALERT_RED = "#a31f1f"; // blink colour for a selected TCP that has closed

/**
 * 144x144 key: small header (HO/PO) over the big TCP.
 * closed: the TCP has closed; the header says CLOSED and `blink` alternates the background red.
 */
function keyImage(header, label, { closed = false, blink = false } = {}) {
  const size = label.length <= 3 ? 52 : label.length <= 5 ? 36 : 24;
  const bg = closed && blink ? ALERT_RED : NAVY;
  const head = closed ? "CLOSED" : header;
  const headColor = closed ? (blink ? "#ffffff" : "#ff8080") : "#7fb2ff";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" rx="16" fill="${bg}"/>
<text x="72" y="34" font-family="Segoe UI, Arial" font-size="24" font-weight="700" fill="${headColor}" text-anchor="middle">${esc(head)}</text>
<text x="72" y="${92 + size / 4}" font-family="Consolas, Segoe UI, Arial" font-size="${size}" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(fit(label, 8))}</text>
</svg>`;
  return toDataUrl(svg);
}

/** 144x144 "Type in STARS" key: white bold text on the same navy as the HO/PO keys. */
function textKeyImage(label) {
  const lines = String(label || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 3);
  if (!lines.length) lines.push("");
  const longest = Math.max(...lines.map((l) => l.length));
  const size = longest <= 2 ? 44 : longest <= 4 ? 34 : longest <= 6 ? 28 : 22;
  const lineH = size * 1.1;
  const top = 72 - (lineH * (lines.length - 1)) / 2 + size * 0.35;
  const text = lines
    .map((l, i) => `<text x="72" y="${(top + i * lineH).toFixed(1)}" font-family="Segoe UI, Arial" font-size="${size}" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(fit(l, 9))}</text>`)
    .join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
<rect width="144" height="144" rx="16" fill="#10233f"/>
${text}
</svg>`;
  return toDataUrl(svg);
}

/**
 * 200x100 touch strip.
 * closed: the selected TCP has closed; `blink` alternates the panel red.
 * @param {{status:string, flash?:boolean, pos?:string, value:string, sub?:string, hint?:string, closed?:boolean, blink?:boolean}} s
 */
function stripImage(s) {
  const value = fit(s.value, 7);
  const valueSize = value.length <= 4 ? 36 : value.length <= 6 ? 28 : 22;
  const panel = s.closed && s.blink ? ALERT_RED : "#0d1a2e";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">
<rect width="200" height="100" fill="#000000"/>
<rect x="2" y="2" width="196" height="96" rx="8" fill="${panel}"/>
<text x="9" y="16" font-family="Segoe UI, Arial" font-size="12" font-weight="600" fill="${s.flash ? "#ffd166" : "#7fb2ff"}">${esc(fit(s.status, 24))}</text>
<text x="191" y="16" font-family="Segoe UI, Arial" font-size="11" fill="#8a8a8a" text-anchor="end">${esc(s.pos || "")}</text>
<text x="100" y="${46 + valueSize / 3}" font-family="Consolas, Segoe UI, Arial" font-size="${valueSize}" font-weight="700" fill="#ffffff" text-anchor="middle">${esc(value)}</text>
<text x="100" y="75" font-family="Segoe UI, Arial" font-size="13" fill="${s.closed ? (s.blink ? "#ffffff" : "#ff8080") : "#c8c8c8"}" text-anchor="middle">${esc(fit(s.sub, 28))}</text>
<text x="100" y="92" font-family="Segoe UI, Arial" font-size="12" fill="#8a8a8a" text-anchor="middle">${esc(fit(s.hint, 30))}</text>
</svg>`;
  return toDataUrl(svg);
}

module.exports = { keyImage, stripImage, textKeyImage, fit, esc };
