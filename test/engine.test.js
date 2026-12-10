"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { Engine } = require("../com.ryanstalets.crcmacros.sdPlugin/bin/engine");
const { positionIdForCallsign } = require("../com.ryanstalets.crcmacros.sdPlugin/bin/roster");

const artcc = require("./fixtures/ZLA.json");
const busy = require("./fixtures/feed-busy.json");
const clone = (o) => JSON.parse(JSON.stringify(o));
const SAN_TWR = positionIdForCallsign(artcc, "SAN_TWR");
const SAN_W_AREA = artcc.facility.childFacilities.find((f) => f.id === "SCT").positions.find((p) => p.callsign === "SAN_W_APP").starsConfiguration.areaId;

function setup({ running = true, state, feed = busy, feedFails = false } = {}) {
  let t = Date.parse("2026-12-10T03:00:00Z");
  const env = {
    running, feed, feedFails, stamp: "a",
    state: state || { onPosition: true, positionId: SAN_TWR, role: "Controller", environment: "Live", startedAt: null, profileId: "p1" },
  };
  const crc = {
    isCrcRunning: async () => env.running,
    logStamp: () => env.stamp,
    readRecentLogs: () => [],
    parseLogs: () => env.state,
    readProfile: () => ({ ArtccId: "ZLA" }),
    lastUsedProfile: () => ({ ArtccId: "ZLA" }),
    localArtccIds: () => ["ZLA"],
    loadArtcc: async () => artcc,
  };
  const engine = new Engine({
    crc,
    now: () => t,
    fetchFeed: async () => { if (env.feedFails) throw new Error("down"); return env.feed; },
  });
  const advance = (ms) => { t += ms; };
  return { engine, env, advance };
}
const labels = (e) => e.list.map((x) => x.label);
const K1 = "knob:1";

test("auto: builds the list from CRC + feed", async () => {
  const { engine } = setup();
  await engine.refresh({ force: true });
  assert.equal(engine.source, "auto");
  assert.deepEqual(labels(engine), ["6G", "C25"]);
  assert.equal(engine.status, "AUTO · SAN_TWR");
});

test("observer shows OBS and still builds the list", async () => {
  const { engine, env } = setup();
  env.state = { ...env.state, role: "Observer" };
  await engine.refresh({ force: true });
  assert.equal(engine.status, "OBS · SAN_TWR");
  assert.deepEqual(labels(engine), ["6G", "C25"]);
});

test("startup mid-session: first refresh finds the position without any new CRC event", async () => {
  const { engine } = setup(); // state comes only from re-reading existing logs
  await engine.refresh();
  assert.equal(engine.source, "auto");
});

test("CRC closed / not connected / sweatbox fall back to the manual list", async () => {
  let s = setup({ running: false });
  await s.engine.refresh({ force: true });
  assert.equal(s.engine.status, "MANUAL · CRC closed");
  assert.deepEqual(labels(s.engine), ["C25", "6G", "5W"]);

  s = setup({ state: { onPosition: false } });
  await s.engine.refresh({ force: true });
  assert.equal(s.engine.status, "MANUAL · not connected");

  s = setup();
  s.env.state = { ...s.env.state, environment: "Sweatbox1" };
  await s.engine.refresh({ force: true });
  assert.equal(s.engine.status, "MANUAL · Sweatbox1");
});

test("selection sticks to the same TCP when the list changes", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true });
  engine.rotate(K1, 1); // C25
  assert.equal(engine.current(K1).entry.label, "C25");
  // 5W opens: list becomes 5W, 6G, C25 — still on C25, and 5W is announced.
  const feed = clone(busy);
  const getty = feed.controllers.find((c) => c.vatsimData?.callsign === "SAN_TWR");
  feed.controllers.push({ ...clone(getty), artccId: "ZLA", primaryPositionId: positionIdForCallsign(artcc, "SAN_W_APP"),
    vatsimData: { callsign: "SAN_W_APP" },
    positions: [{ facilityId: "SCT", positionId: positionIdForCallsign(artcc, "SAN_W_APP"), positionName: "West", isPrimary: true, isActive: true,
      starsData: { subset: 5, sectorId: "W", areaId: SAN_W_AREA, assumedTcps: [] } }] });
  env.feed = feed;
  advance(16000);
  await engine.refresh();
  assert.deepEqual(labels(engine), ["5W", "6G", "C25"]);
  assert.equal(engine.current(K1).entry.label, "C25");
  assert.equal(engine.flashText(), "+5W ONLINE");
  advance(7000);
  assert.equal(engine.flashText(), null);
});

// Getty (6G) closes: SCT_1_APP logs off and Center stops covering it. Only C25 is left.
function gettyClosed() {
  const feed = clone(busy);
  feed.controllers = feed.controllers.filter((c) => c.vatsimData?.callsign !== "SCT_1_APP");
  for (const p of feed.controllers.find((c) => c.vatsimData?.callsign === "LAX_25_CTR").positions) if (p.facilityId === "SCT") p.isActive = false;
  return feed;
}

test("selected TCP closes: it stays selected, marked closed, and says so", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).entry.label, "6G");
  env.feed = gettyClosed();
  advance(16000);
  await engine.refresh();
  assert.deepEqual(labels(engine), ["C25"]);
  const c = engine.current(K1);
  assert.equal(c.closed, true);
  assert.equal(c.entry.label, "6G"); // not quietly moved to C25
  assert.equal(engine.flashText(), "6G OFFLINE");

  // Still closed on later refreshes, even after the flash is gone.
  advance(16000);
  await engine.refresh();
  assert.equal(engine.current(K1).closed, true);
});

test("the last TCP closes: the selection still shows as closed, not empty", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true });      // 6G, C25
  assert.equal(engine.current(K1).entry.label, "6G");
  env.feed = { ...busy, controllers: [] };
  advance(16000);
  await engine.refresh();
  assert.deepEqual(labels(engine), []);
  assert.equal(engine.current(K1).closed, true);
  assert.equal(engine.current(K1).entry.label, "6G");
  assert.equal(engine.current("knob:9"), null); // a selector that never had a TCP: nothing to show
  // Someone else opens first: still closed until you pick.
  env.feed = gettyClosed();
  advance(16000);
  await engine.refresh();
  assert.deepEqual(labels(engine), ["C25"]);
  assert.equal(engine.current(K1).closed, true);
});

test("a closed TCP that comes back is selected again", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).entry.label, "6G");
  env.feed = gettyClosed();
  advance(16000);
  await engine.refresh();
  assert.equal(engine.current(K1).closed, true);
  env.feed = busy;
  advance(16000);
  await engine.refresh();
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "6G");
});

test("picking again clears closed: a turn lands next to where the closed TCP was", async () => {
  const { engine } = setup();
  engine.setSettings({ mode: "manual", tcps: "A\nB\nC" });
  await engine.refresh({ force: true });
  engine.rotate(K1, 1); // B
  engine.rotate("knob:2", 1); // B
  engine.rotate("knob:3", 1); // B
  engine.setSettings({ ...engine.settings, tcps: "A\nC" });
  await engine.refresh({ force: true });
  for (const k of [K1, "knob:2", "knob:3"]) assert.equal(engine.current(k).closed, true);
  assert.equal(engine.rotate(K1, 1), "C");  // the one after B
  assert.equal(engine.rotate("knob:2", -1), "A"); // the one before B
  assert.equal(engine.selectFirst("knob:3"), "A");
  for (const k of [K1, "knob:2", "knob:3"]) assert.equal(engine.current(k).closed, false);
});

test("falling back to the manual list at the same position shows a missing TCP as closed", async () => {
  const { engine, env, advance } = setup();
  engine.setSettings({ tcps: "C25\n5W" });
  await engine.refresh({ force: true }); // auto: 6G, C25
  assert.equal(engine.current(K1).entry.label, "6G");
  env.running = false;                   // CRC closes: manual list C25, 5W
  advance(16000);
  await engine.refresh({ force: true });
  assert.equal(engine.source, "manual");
  assert.equal(engine.current(K1).closed, true);
  assert.equal(engine.current(K1).entry.label, "6G");
  env.running = true;                    // back on the same position: 6G is there again
  advance(16000);
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "6G");
});

test("a new position starts fresh: missing TCPs go quietly to the first, not closed", async () => {
  const { engine, env, advance } = setup({ running: false });
  engine.setSettings({ testCallsign: "SAN_W_APP" }); // 6G, 5S, C25
  await engine.refresh({ force: true });
  engine.rotate(K1, 1); // 5S
  engine.setSettings({ ...engine.settings, testCallsign: "SAN_TWR" }); // 6G, C25: no 5S
  advance(16000);
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "6G");
  assert.equal(engine.flashText(), null);
});

test("switching between Manual and Auto mode starts fresh", async () => {
  const { engine } = setup();
  await engine.refresh({ force: true }); // auto: 6G, C25
  engine.setSettings({ ...engine.settings, mode: "manual", tcps: "X\nY" });
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "X");
});

test("a saved TCP that isn't online after a restart starts at the first TCP", async () => {
  const { engine } = setup();
  engine.setSettings({ selections: { [K1]: "5W" } });
  await engine.refresh({ force: true }); // 6G, C25
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "6G");
});

test("saved selections arriving after the knob was first drawn still apply", async () => {
  const { engine } = setup();
  engine.current(K1);                    // Stream Deck drew the knob before settings came
  await engine.refresh({ force: true }); // 6G, C25
  engine.setSettings({ selections: { [K1]: "C25" } });
  assert.equal(engine.current(K1).entry.label, "C25");
  engine.rotate(K1, 1);                  // 6G — now chosen
  engine.setSettings({ ...engine.settings, selections: { [K1]: "C25" } }); // e.g. a settings save
  assert.equal(engine.current(K1).entry.label, "6G");
});

test("feed down: keep the last list for a while, then fall back to manual", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true });
  env.feedFails = true;
  advance(40000);
  await engine.refresh();
  assert.equal(engine.source, "auto");
  assert.match(engine.status, /^FEED OFFLINE/);
  advance(4 * 60000);
  await engine.refresh();
  assert.equal(engine.status, "MANUAL · FEED OFFLINE");
});

test("pinned TCPs are added in auto mode", async () => {
  const { engine } = setup();
  engine.setSettings({ pinned: "Tower=5S\nC25" });
  await engine.refresh({ force: true });
  assert.deepEqual(labels(engine), ["6G", "C25", "Tower"]);
});

test("test mode: pretend to be a position with CRC closed", async () => {
  const { engine } = setup({ running: false });
  engine.setSettings({ testCallsign: "SAN_W_APP" });
  await engine.refresh({ force: true });
  assert.equal(engine.status, "TEST · SAN_W_APP");
  assert.deepEqual(labels(engine), ["6G", "5S", "C25"]);
});

test("manual mode ignores CRC entirely", async () => {
  const { engine } = setup();
  engine.setSettings({ mode: "manual", tcps: "A\nB" });
  await engine.refresh({ force: true });
  assert.equal(engine.status, "MANUAL");
  assert.deepEqual(labels(engine), ["A", "B"]);
});

test("moving to another position doesn't flash +ONLINE for the new list", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true }); // SAN_TWR: 6G, C25
  env.state = { ...env.state, positionId: positionIdForCallsign(artcc, "SAN_W_APP") };
  advance(16000);
  await engine.refresh({ force: true }); // SAN_W_APP: adds 5S
  assert.deepEqual(labels(engine), ["6G", "5S", "C25"]);
  assert.equal(engine.flashText(), null);
});

test("saved selection is restored after a restart", async () => {
  const { engine } = setup();
  engine.setSettings({ selections: { [K1]: "C25" } });
  await engine.refresh({ force: true });
  assert.equal(engine.current(K1).entry.label, "C25");
});

test("each selector keeps its own selection", async () => {
  const { engine } = setup({ running: false });
  engine.setSettings({ testCallsign: "SAN_W_APP" }); // 6G, 5S, C25
  await engine.refresh({ force: true });
  const K2 = "knob:2", B = "key:abc";
  engine.rotate(K1, 1);
  engine.rotate(K2, 2);
  assert.equal(engine.current(K1).entry.label, "5S");
  assert.equal(engine.current(K2).entry.label, "C25");
  assert.equal(engine.current(B).entry.label, "6G"); // a new selector starts at the first TCP
  engine.rotate(B, -1);
  assert.equal(engine.current(B).entry.label, "C25");
  engine.selectFirst(K2);
  assert.equal(engine.current(K2).entry.label, "6G");
  assert.equal(engine.current(K1).entry.label, "5S");
});

test("a selection restored before its TCP is online is picked up when it appears", async () => {
  const { engine } = setup();
  engine.restore("key:abc", "C25");
  await engine.refresh({ force: true }); // 6G, C25
  assert.equal(engine.current("key:abc").entry.label, "C25");
});

test("only the selectors on a closed TCP show as closed, and it's announced once", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true }); // 6G, C25
  engine.rotate("knob:2", 0);                // 6G
  engine.restore("key:abc", "6G");
  engine.rotate(K1, 1);                      // C25
  env.feed = gettyClosed();
  advance(16000);
  await engine.refresh();
  assert.equal(engine.current("knob:2").closed, true);
  assert.equal(engine.current("key:abc").closed, true);
  assert.equal(engine.current(K1).closed, false);
  assert.equal(engine.current(K1).entry.label, "C25");
  assert.equal(engine.flashText(), "6G OFFLINE");
});

test("nothing online: picking acknowledges a closed TCP, and the next TCP to open starts fresh", async () => {
  const { engine, env, advance } = setup();
  await engine.refresh({ force: true }); // 6G, C25
  assert.equal(engine.current(K1).entry.label, "6G");
  assert.equal(engine.current("knob:2").entry.label, "6G");
  assert.equal(engine.current("key:abc").entry.label, "6G");
  env.feed = { ...busy, controllers: [] };
  advance(16000);
  await engine.refresh();
  for (const id of [K1, "knob:2", "key:abc"]) assert.equal(engine.current(id).closed, true);

  engine.rotate(K1, 1);          // turn the knob
  engine.selectFirst("knob:2");  // tap the strip
  engine.rotate("key:abc", 1);   // hold the button
  for (const id of [K1, "knob:2", "key:abc"]) assert.equal(engine.current(id), null); // plain "—", no blink

  env.feed = gettyClosed();      // C25 opens: shown like a fresh start, and announced
  advance(16000);
  await engine.refresh();
  for (const id of [K1, "knob:2", "key:abc"]) {
    assert.equal(engine.current(id).closed, false);
    assert.equal(engine.current(id).entry.label, "C25");
  }
  assert.equal(engine.flashText(), "+C25 ONLINE");
});

test("nothing online and nothing closed: picking does nothing", () => {
  const { engine } = setup();
  assert.equal(engine.rotate(K1, 1), "");
  assert.equal(engine.current(K1), null);
});
