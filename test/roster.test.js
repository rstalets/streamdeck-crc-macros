// Fixtures: test/fixtures/ZLA.json (vNAS ARTCC data) and feed-busy.json
// (a real vNAS live feed snapshot with names/CIDs scrubbed). In that snapshot:
//   SCT_1_APP   SCT Consolidated (Getty) 6G, covering 5W and many others
//   LAX_25_CTR  Center sector 25, also top-down on SCT Getty and L30 Final
//   SAN_TWR     SAN Local Control 5S
//   plus SBA and LAS positions.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRoster, findMe, positionIdForCallsign } = require("../com.ryanstalets.crcmacros.sdPlugin/bin/roster");

const artcc = require("./fixtures/ZLA.json");
const busy = require("./fixtures/feed-busy.json");
const clone = (o) => JSON.parse(JSON.stringify(o));
const pos = (cs) => positionIdForCallsign(artcc, cs);
const labels = (r) => r.entries.map((e) => e.label);

function addController(feed, callsign, { observer = false } = {}) {
  const id = pos(callsign);
  const f = clone(feed);
  const sct = artcc.facility.childFacilities.find((x) => x.id === "SCT");
  const p = sct.positions.find((x) => x.id === id);
  const t = sct.starsConfiguration.tcps.find((x) => x.id === p.starsConfiguration.tcpId);
  f.controllers.push({
    artccId: "ZLA", primaryFacilityId: "SCT", primaryPositionId: id, role: observer ? "Observer" : "Controller",
    isActive: !observer, isObserver: observer, loginTime: "2026-12-10T03:00:00Z",
    vatsimData: { callsign: observer ? "1_OBS" : callsign },
    positions: [{ facilityId: "SCT", positionId: id, positionName: p.name, isPrimary: true, isActive: !observer,
      starsData: { subset: t.subset, sectorId: t.sectorId, areaId: p.starsConfiguration.areaId, assumedTcps: [] } }],
  });
  return f;
}

test("tower (SAN_TWR): covering TRACON + Center, no towers, no duplicates", () => {
  const r = buildRoster({ artcc, positionId: pos("SAN_TWR"), feed: busy });
  assert.equal(r.me.kind, "tower");
  assert.deepEqual(labels(r), ["6G", "C25"]); // 6G is held by SCT_1_APP and LAX_25_CTR top-down: listed once
  assert.equal(r.entries[0].sub, "Consolidated (Getty)");
});

test("5W opens: it appears on its own; while closed it stays hidden under 6G", () => {
  assert.ok(!labels(buildRoster({ artcc, positionId: pos("SAN_TWR"), feed: busy })).includes("5W"));
  const r = buildRoster({ artcc, positionId: pos("SAN_TWR"), feed: addController(busy, "SAN_W_APP") });
  assert.deepEqual(labels(r), ["5W", "6G", "C25"]);
});

test("observers are never handoff targets", () => {
  const r = buildRoster({ artcc, positionId: pos("SAN_TWR"), feed: addController(busy, "SAN_W_APP", { observer: true }) });
  assert.deepEqual(labels(r), ["6G", "C25"]);
});

test("TRACON (SAN_W_APP, San Diego area): other TRACON, then towers in my area, then Center", () => {
  const r = buildRoster({ artcc, positionId: pos("SAN_W_APP"), feed: busy });
  assert.equal(r.me.kind, "tracon");
  assert.deepEqual(labels(r), ["6G", "5S", "C25"]);
  assert.deepEqual(r.entries.map((e) => e.group), ["tracon", "tower", "center"]);
  assert.equal(r.entries[1].sub, "SAN Local Control");
});

test("TRACON tower scope: area vs whole facility", () => {
  const moorpark = pos("BUR_M_APP"); // Burbank area: SAN is not in it
  assert.deepEqual(labels(buildRoster({ artcc, positionId: moorpark, feed: busy })), ["6G", "C25"]);
  assert.deepEqual(labels(buildRoster({ artcc, positionId: moorpark, feed: busy, towerScope: "facility" })), ["6G", "5S", "C25"]);
  assert.deepEqual(labels(buildRoster({ artcc, positionId: moorpark, feed: busy, includeTowers: false, includeCenter: false })), ["6G"]);
});

test("my own TCPs (and the ones I'm covering) are excluded", () => {
  const feed = addController(busy, "SAN_W_APP");
  const me = feed.controllers[feed.controllers.length - 1];
  me.positions[0].starsData.assumedTcps = ["5W", "5S"];
  const r = buildRoster({ artcc, positionId: pos("SAN_W_APP"), feed, me });
  assert.ok(!labels(r).includes("5W"));
});

test("other STARS facilities (L30, SBA) never show up for SCT", () => {
  const r = buildRoster({ artcc, positionId: pos("SAN_W_APP"), feed: busy });
  for (const l of ["1F", "1H", "1S", "1Y"]) assert.ok(!labels(r).includes(l), l);
});

test("Center prefix is configurable", () => {
  const r = buildRoster({ artcc, positionId: pos("SAN_TWR"), feed: busy, centerPrefix: "Z" });
  assert.deepEqual(labels(r), ["6G", "Z25"]);
});

test("Center positions fall back to manual for now", () => {
  const r = buildRoster({ artcc, positionId: pos("LAX_25_CTR"), feed: busy });
  assert.equal(r.me.kind, "center");
  assert.match(r.unsupported, /manual/);
});

test("findMe matches by primary position and login time", () => {
  const sanTwr = busy.controllers.find((c) => c.vatsimData?.callsign === "SAN_TWR");
  const t = Date.parse(sanTwr.loginTime);
  assert.equal(findMe(busy, pos("SAN_TWR"), t + 20000), sanTwr);
  assert.equal(findMe(busy, pos("SAN_TWR"), t + 10 * 60000), null); // different session
});
