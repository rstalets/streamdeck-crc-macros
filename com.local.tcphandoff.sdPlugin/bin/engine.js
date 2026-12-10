// Decides what is on the dial: the automatic list (from CRC + the vNAS feed)
// or the manual list, plus the current selection and a status line.
// All I/O comes in through `deps`, so this is testable without Stream Deck.
"use strict";
const { buildRoster, findMe, positionIdForCallsign, indexArtcc } = require("./roster");

const FEED_URL = "https://live.env.vnas.vatsim.net/data-feed/controllers.json";
const FEED_EVERY_MS = 15000;      // live feed poll interval
const FEED_GRACE_MS = 3 * 60000;  // keep the last good list this long if the feed is down
const CRC_CHECK_MS = 15000;       // is CRC.exe still running?
const LOG_RESCAN_MS = 60000;      // re-read logs at least this often even if unchanged
const FLASH_MS = 6000;

const DEFAULTS = {
  mode: "auto",          // "auto" | "manual"
  tcps: "C25\n6G\n5W",   // manual list (also the fallback)
  pinned: "",            // always added in auto mode
  includeTowers: true,
  towerScope: "area",    // "area" | "facility"
  includeCenter: true,
  centerPrefix: "C",
  testCallsign: "",      // pretend to be this position (e.g. SAN_TWR)
  resetAfter: false,
  delay: 10,
  focusTitle: "STARS",   // bring the CRC window whose title contains this to the front first ("" = don't)
  selected: "",          // label of the selected TCP
};

// "Getty=6G" -> { label: "Getty", text: "6G" };  "6G" -> { label: "6G", text: "6G" }
function parseList(text, group) {
  return String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const eq = l.indexOf("=");
      const e = eq > 0 ? { label: l.slice(0, eq).trim(), text: l.slice(eq + 1).trim() } : { label: l, text: l };
      return { ...e, sub: group === "pinned" ? "pinned" : "", group };
    });
}

async function defaultFetchFeed() {
  const res = await fetch(FEED_URL, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "tcp-handoff-streamdeck" } });
  if (!res.ok) throw new Error(`feed HTTP ${res.status}`);
  return res.json();
}

class Engine {
  constructor(deps) {
    this.crc = deps.crc;
    this.fetchFeed = deps.fetchFeed || defaultFetchFeed;
    this.now = deps.now || Date.now;
    this.log = deps.log || (() => {});
    this.settings = { ...DEFAULTS };
    this.list = []; // filled by the first refresh
    this.index = 0;
    this.status = "STARTING…";
    this.detail = "";       // longer description for the settings panel
    this.source = "manual"; // "auto" | "manual"
    this.flash = null;      // { text, until }
    this.feed = null;
    this.feedAt = 0;        // last successful fetch
    this.feedTriedAt = 0;
    this.crcState = null;
    this.crcStamp = null;
    this.crcScanAt = 0;
    this.crcRunning = null;
    this.crcCheckedAt = 0;
    this.lastRefreshAt = 0;
  }

  setSettings(s) {
    this.settings = { ...DEFAULTS, ...s };
    if (this.settings.selected) this._select(this.settings.selected);
  }

  current() {
    if (!this.list.length) return null;
    const i = Math.min(Math.max(this.index, 0), this.list.length - 1);
    return { list: this.list, i, entry: this.list[i] };
  }

  rotate(ticks) {
    const n = this.list.length;
    if (!n) return;
    this.index = (((this.index + ticks) % n) + n) % n;
    this.settings.selected = this.list[this.index].label;
  }

  selectFirst() {
    this.index = 0;
    this.settings.selected = this.list[0]?.label || "";
  }

  flashText() {
    return this.flash && this.flash.until > this.now() ? this.flash.text : null;
  }

  _select(label) {
    const j = this.list.findIndex((e) => e.label === label);
    if (j >= 0) this.index = j;
  }

  /** Replace the list, keeping the selected TCP if it is still there. */
  _setList(list, { announce }) {
    const before = this.current();
    const beforeLabels = new Set(this.list.map((e) => e.label));
    const sel = this.settings.selected || before?.entry.label;
    const oldIndex = this.index;
    this.list = list;
    const j = list.findIndex((e) => e.label === sel);
    if (j >= 0) this.index = j;
    else {
      this.index = Math.min(oldIndex, Math.max(list.length - 1, 0));
      if (announce && sel && list.length && beforeLabels.has(sel)) this.flash = { text: `${sel} OFFLINE`, until: this.now() + FLASH_MS };
    }
    this.settings.selected = list[this.index]?.label || this.settings.selected;
    if (announce) {
      const added = list.filter((e) => !beforeLabels.has(e.label) && e.group !== "pinned").map((e) => e.label);
      if (added.length) this.flash = { text: `+${added.join(" +")} ONLINE`, until: this.now() + FLASH_MS };
    }
  }

  _manual(status, detail) {
    const wasAuto = this.source === "auto";
    this.source = "manual";
    this.status = status;
    this.detail = detail || "";
    this._setList(parseList(this.settings.tcps, "manual"), { announce: false });
    if (wasAuto) this.flash = null;
  }

  /** Re-derive everything. Cheap when nothing changed; safe to call often. */
  async refresh({ force = false } = {}) {
    const now = this.now();
    this.lastRefreshAt = now;
    const s = this.settings;
    if (s.mode === "manual") return this._manual("MANUAL", "Manual mode: the dial uses your manual list.");

    // 1. Where am I?
    let positionId, artccId, role, startedAt = null, testing = false;
    if (s.testCallsign.trim()) {
      testing = true;
      artccId = this.crc.lastUsedProfile()?.ArtccId || this.crc.localArtccIds()[0];
      role = "Test";
    } else {
      if (force || now - this.crcCheckedAt >= CRC_CHECK_MS || this.crcRunning === null) {
        this.crcRunning = await this.crc.isCrcRunning();
        this.crcCheckedAt = now;
      }
      if (!this.crcRunning) return this._manual("MANUAL · CRC closed", "CRC is not running, so the dial uses your manual list.");
      const stamp = this.crc.logStamp();
      if (force || stamp !== this.crcStamp || now - this.crcScanAt >= LOG_RESCAN_MS || !this.crcState) {
        this.crcState = this.crc.parseLogs(this.crc.readRecentLogs());
        this.crcStamp = stamp;
        this.crcScanAt = now;
      }
      const st = this.crcState;
      if (!st.onPosition) return this._manual("MANUAL · not connected", "CRC is open but not connected to a position, so the dial uses your manual list.");
      if (st.environment && st.environment !== "Live") return this._manual(`MANUAL · ${st.environment}`, `Connected to ${st.environment}; the live feed only covers the live network.`);
      positionId = st.positionId;
      role = st.role;
      startedAt = st.startedAt;
      artccId = this.crc.readProfile(st.profileId)?.ArtccId;
    }

    // 2. ARTCC data (from CRC's local copy).
    let artcc = null;
    const tryIds = artccId ? [artccId] : this.crc.localArtccIds();
    for (const id of tryIds) {
      try {
        const a = await this.crc.loadArtcc(id);
        if (!a) continue;
        if (testing) positionId = positionIdForCallsign(a, s.testCallsign);
        if (!positionId) continue;
        const hasPos = indexArtcc(a).positions.has(positionId);
        if (hasPos || tryIds.length === 1) { artcc = a; artccId = id; break; }
      } catch (e) {
        this.log(`ARTCC ${id}: ${e.message}`);
      }
    }
    if (testing && !positionId) return this._manual("MANUAL · test callsign?", `Test callsign "${s.testCallsign}" was not found in the ARTCC data.`);
    if (!artcc) return this._manual("MANUAL · no ARTCC data", "Couldn't load the ARTCC data for your position.");

    // 3. Live feed.
    let feedOffline = false;
    if (force || now - this.feedTriedAt >= FEED_EVERY_MS || !this.feed) {
      this.feedTriedAt = now;
      try {
        this.feed = await this.fetchFeed();
        this.feedAt = now;
      } catch (e) {
        this.log(`feed: ${e.message}`);
      }
    }
    if (!this.feed || now - this.feedAt > FEED_GRACE_MS) {
      return this._manual("MANUAL · FEED OFFLINE", "The vNAS live feed can't be reached, so the dial uses your manual list.");
    }
    if (now - this.feedAt > FEED_EVERY_MS * 2) feedOffline = true;

    // 4. Build the list.
    const me = testing ? null : findMe(this.feed, positionId, startedAt);
    const r = buildRoster({
      artcc, positionId, feed: this.feed, me,
      includeTowers: s.includeTowers, towerScope: s.towerScope,
      includeCenter: s.includeCenter, centerPrefix: s.centerPrefix || "C",
    });
    const who = r.me ? r.me.callsign || r.me.positionName : positionId;
    if (r.unsupported) return this._manual(`MANUAL · ${who}`, `${who}: ${r.unsupported}.`);

    const list = r.entries.map((e) => ({ label: e.label, text: e.text, sub: e.sub, group: e.group }));
    for (const p of parseList(s.pinned, "pinned")) if (!list.some((e) => e.label === p.label)) list.push(p);

    const tag = feedOffline ? "FEED OFFLINE" : role === "Observer" ? "OBS" : role === "Test" ? "TEST" : "AUTO";
    // Only announce +ONLINE/OFFLINE for changes at the same position, not when you move positions.
    const samePosition = this.source === "auto" && this.lastPositionId === positionId;
    this.lastPositionId = positionId;
    this.source = "auto";
    this.status = `${tag} · ${who}`;
    this.detail =
      `${r.me.artccId} · ${r.me.facilityName} · ${r.me.positionName} (${r.me.kind})` +
      (role === "Observer" ? " — observing" : role === "Test" ? " — test mode" : "") +
      (me ? "" : testing ? "" : " — not yet in the live feed") +
      `\n${list.length ? list.map((e) => `${e.label}${e.sub ? " " + e.sub : ""}`).join("\n") : "No relevant TCPs online."}`;
    if (!samePosition) this.flash = null;
    this._setList(list, { announce: samePosition });
  }
}

module.exports = { Engine, DEFAULTS, parseList, FEED_EVERY_MS };
