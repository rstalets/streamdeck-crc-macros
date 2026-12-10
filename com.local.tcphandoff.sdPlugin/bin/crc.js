// Works out what CRC is doing right now, from files CRC already writes.
// Nothing here waits for an event: every call re-derives the current state,
// so plugin restarts and profile switches mid-session just work.
"use strict";
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const CRC_DIR = path.join(process.env.LOCALAPPDATA || "", "CRC");

// --- Log parsing -----------------------------------------------------------

const RE = {
  appStart: /\bCRC version \S+ starting up\b/,
  profile: /Starting client session with profile (.+) \(([0-9a-f-]{36})\)/i,
  sessionStart: /Starting session, environment (\w+), position (\w+), role "(\w+)"/,
  sessionEnd: /\bEnding server session\b/,
  time: /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d+ [+-]\d\d:\d\d)/,
};

function parseTime(line) {
  const m = RE.time.exec(line);
  if (!m) return null;
  // "2026-12-09 22:05:24.126 -06:00" -> ISO
  const t = Date.parse(m[1].replace(" ", "T").replace(" ", ""));
  return Number.isNaN(t) ? null : t;
}

/**
 * Reads CRC log text (newest file last) and returns the current session state.
 * Walks backwards: the newest session start / end / app start decides.
 * @param {string[]} texts log file contents, oldest first
 */
function parseLogs(texts) {
  const state = { onPosition: false, positionId: null, role: null, environment: null, startedAt: null, profileId: null, profileName: null };
  let decided = false;
  for (let f = texts.length - 1; f >= 0; f--) {
    const lines = texts[f].split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (!decided) {
        if (RE.sessionEnd.test(line) || RE.appStart.test(line)) {
          decided = true; // off position; keep looking for the profile only within this app run
          if (RE.appStart.test(line)) return state;
          continue;
        }
        const s = RE.sessionStart.exec(line);
        if (s) {
          Object.assign(state, { onPosition: true, environment: s[1], positionId: s[2], role: s[3], startedAt: parseTime(line) });
          decided = true;
          continue;
        }
      }
      const p = RE.profile.exec(line);
      if (p) {
        state.profileName = p[1];
        state.profileId = p[2];
        return state;
      }
      if (decided && RE.appStart.test(line)) return state; // profile line belongs to this app run only
    }
  }
  return state;
}

function readRecentLogs(maxFiles = 7) {
  const dir = path.join(CRC_DIR, "Logs");
  let files;
  try {
    files = fs.readdirSync(dir).filter((f) => /^Log\d{8}\.txt$/.test(f)).sort();
  } catch {
    return [];
  }
  return files.slice(-maxFiles).map((f) => {
    try { return fs.readFileSync(path.join(dir, f), "utf8"); } catch { return ""; }
  });
}

// Fingerprint of the newest log so we only re-parse when it changes.
function logStamp() {
  const dir = path.join(CRC_DIR, "Logs");
  try {
    const newest = fs.readdirSync(dir).filter((f) => /^Log\d{8}\.txt$/.test(f)).sort().pop();
    if (!newest) return "none";
    const st = fs.statSync(path.join(dir, newest));
    return `${newest}:${st.size}:${st.mtimeMs}`;
  } catch {
    return "none";
  }
}

// --- Profiles / ARTCC data -------------------------------------------------

function readProfile(profileId) {
  if (!profileId) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(CRC_DIR, "Profiles", `${profileId}.json`), "utf8"));
  } catch {
    return null;
  }
}

/** Most recently used CRC profile (for test mode when CRC isn't connected). */
function lastUsedProfile() {
  const dir = path.join(CRC_DIR, "Profiles");
  let best = null;
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
        if (!best || String(j.LastUsedAt || "") > String(best.LastUsedAt || "")) best = j;
      } catch {}
    }
  } catch {}
  return best;
}

const artccCache = new Map(); // id -> { mtimeMs, data }

/** Loads ARTCC data from CRC's local copy; falls back to the public vNAS API. */
async function loadArtcc(artccId) {
  if (!artccId) return null;
  const file = path.join(CRC_DIR, "ARTCCs", `${artccId}.json`);
  try {
    const st = fs.statSync(file);
    const hit = artccCache.get(artccId);
    if (hit && hit.mtimeMs === st.mtimeMs) return hit.data;
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    artccCache.set(artccId, { mtimeMs: st.mtimeMs, data });
    return data;
  } catch {}
  const hit = artccCache.get(artccId);
  if (hit) return hit.data;
  const res = await fetch(`https://data-api.vnas.vatsim.net/api/artccs/${encodeURIComponent(artccId)}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`ARTCC ${artccId}: HTTP ${res.status}`);
  const data = await res.json();
  artccCache.set(artccId, { mtimeMs: 0, data });
  return data;
}

/** Every ARTCC CRC has downloaded (used to find a position whose ARTCC is unknown). */
function localArtccIds() {
  try {
    return fs.readdirSync(path.join(CRC_DIR, "ARTCCs")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
  } catch {
    return [];
  }
}

// --- Process check ---------------------------------------------------------

function isCrcRunning() {
  return new Promise((resolve) => {
    execFile("tasklist", ["/FI", "IMAGENAME eq CRC.exe", "/NH", "/FO", "CSV"], { windowsHide: true }, (err, out) => {
      if (err) return resolve(true); // can't tell: don't block on it
      resolve(/"CRC\.exe"/i.test(out));
    });
  });
}

module.exports = { parseLogs, readRecentLogs, logStamp, readProfile, lastUsedProfile, loadArtcc, localArtccIds, isCrcRunning, CRC_DIR };
