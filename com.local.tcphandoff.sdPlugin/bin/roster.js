// Pure logic: given ARTCC config, your position, and the vNAS live feed,
// work out which handoff TCPs belong on the dial. No I/O here (easy to test).
"use strict";

const indexCache = new WeakMap();

/** Index an ARTCC config (vNAS /api/artccs/<id> format). Cached per object. */
function indexArtcc(artcc) {
  const hit = indexCache.get(artcc);
  if (hit) return hit;
  const idx = buildIndex(artcc);
  indexCache.set(artcc, idx);
  return idx;
}

function buildIndex(artcc) {
  const facilities = new Map(); // id -> { f, parent }
  const positions = new Map(); // id -> { p, facility }
  const walk = (f, parent) => {
    facilities.set(f.id, { f, parent });
    for (const p of f.positions || []) positions.set(p.id, { p, facility: f });
    for (const c of f.childFacilities || []) walk(c, f);
  };
  walk(artcc.facility, null);
  return { id: artcc.id || artcc.facility.id, root: artcc.facility, facilities, positions };
}

/** The facility whose STARS config applies (a tower's parent TRACON, or itself). */
function starsFacility(idx, facilityId) {
  const e = idx.facilities.get(facilityId);
  if (!e) return null;
  if (e.f.starsConfiguration) return e.f;
  if (e.parent && e.parent.starsConfiguration) return e.parent;
  return null;
}

/** "tower" | "tracon" | "center" | "other" for a configured position. */
function positionKind(p, facility) {
  if (p.eramConfiguration) return "center";
  if (p.starsConfiguration) return p.starsConfiguration.colorSet === "Tdw" || facility.type === "Atct" ? "tower" : "tracon";
  return facility && /Atct/.test(facility.type) ? "tower" : "other";
}

function tcpOf(idx, facilityId, tcpId) {
  const s = starsFacility(idx, facilityId);
  const t = s && (s.starsConfiguration.tcps || []).find((x) => x.id === tcpId);
  return t ? `${t.subset}${t.sectorId}` : null;
}

/** Airports covered by a STARS area (by area id). */
function areaAirports(stars, areaId) {
  const a = (stars?.starsConfiguration?.areas || []).find((x) => x.id === areaId);
  return new Set(a ? a.underlyingAirports || [] : []);
}

// Strip-friendly position name.
function nameFor(kind, facilityId, positionName) {
  if (kind === "tower") return `${facilityId} ${positionName}`;
  return positionName || "";
}

const tcpSortKey = (t) => t.replace(/^(\d+)/, (m) => m.padStart(3, "0"));

/**
 * @param {object} opts
 *   artcc          ARTCC config JSON
 *   positionId     your CRC position id
 *   feed           vNAS live feed JSON ({ controllers: [...] })
 *   me             optional: your controller entry in the feed (adds secondary positions)
 *   includeTowers  default true
 *   towerScope     "area" (towers in your area's airports) | "facility" (all towers in your TRACON)
 *   includeCenter  default true
 *   centerPrefix   default "C"  (typed before an ERAM sector id: C25)
 *   groupOrder     default ["tracon","tower","center"]
 * @returns {{ me: object, entries: object[] } | { me: object, unsupported: string }}
 */
function buildRoster(opts) {
  const {
    artcc, positionId, feed, me = null,
    includeTowers = true, towerScope = "area", includeCenter = true,
    centerPrefix = "C", groupOrder = ["tracon", "tower", "center"],
  } = opts;
  const idx = indexArtcc(artcc);
  const mine = idx.positions.get(positionId);
  if (!mine) return { me: null, unsupported: "position not in ARTCC data" };

  const myKind = positionKind(mine.p, mine.facility);
  const myStars = starsFacility(idx, mine.facility.id);
  const meInfo = {
    artccId: idx.id,
    facilityId: mine.facility.id,
    facilityName: mine.facility.name,
    positionName: mine.p.name,
    callsign: mine.p.callsign,
    kind: myKind,
    starsFacilityId: myStars?.id || null,
  };
  if (myKind === "center") return { me: meInfo, unsupported: "Center positions use the manual list for now" };
  if (!myStars) return { me: meInfo, unsupported: "no STARS facility for this position" };

  // TCPs that are yours (never hand off to yourself).
  const myTcps = new Set();
  const myTcp = mine.p.starsConfiguration && tcpOf(idx, mine.facility.id, mine.p.starsConfiguration.tcpId);
  if (myTcp) myTcps.add(myTcp);
  const myAreas = new Set(mine.p.starsConfiguration?.areaId ? [mine.p.starsConfiguration.areaId] : []);
  for (const p of me?.positions || []) {
    if (!p.starsData) continue;
    myTcps.add(`${p.starsData.subset}${p.starsData.sectorId}`);
    for (const t of p.starsData.assumedTcps || []) myTcps.add(t);
    if (p.starsData.areaId && p.facilityId === myStars.id) myAreas.add(p.starsData.areaId);
  }

  // Airports "you" cover: a tower covers its own airport; a TRACON position covers its area(s).
  const myAirports = new Set();
  if (myKind === "tower") myAirports.add(mine.facility.id);
  else for (const a of myAreas) for (const ap of areaAirports(myStars, a)) myAirports.add(ap);

  // Everyone else who is actually working a position right now.
  const online = [];
  for (const c of feed?.controllers || []) {
    if (c.isObserver || c.role === "Observer") continue;
    if (c.artccId && c.artccId !== idx.id) continue;
    if (me && c === me) continue;
    for (const p of c.positions || []) {
      if (!p.isActive) continue;
      const cfg = idx.positions.get(p.positionId);
      const facility = cfg?.facility || idx.facilities.get(p.facilityId)?.f;
      if (!facility) continue;
      const kind = cfg ? positionKind(cfg.p, facility) : p.eramData ? "center" : "tracon";
      let tcp = null;
      if (kind === "center" && p.eramData?.sectorId) tcp = `${centerPrefix}${p.eramData.sectorId}`;
      else if (p.starsData) tcp = `${p.starsData.subset}${p.starsData.sectorId}`;
      if (!tcp) continue;
      online.push({
        tcp, kind, facilityId: facility.id,
        starsFacilityId: starsFacility(idx, facility.id)?.id || null,
        areaId: p.starsData?.areaId || null,
        name: nameFor(kind, facility.id, p.positionName),
        callsign: c.vatsimData?.callsign || "",
        isPrimary: !!p.isPrimary,
      });
    }
  }

  const groups = { tracon: [], tower: [], center: [] };
  for (const e of online) {
    if (myTcps.has(e.tcp) && e.kind !== "center") continue;
    if (e.kind === "center") {
      if (includeCenter && e.facilityId === idx.root.id) groups.center.push(e);
    } else if (e.starsFacilityId !== myStars.id) {
      continue; // other STARS facilities: handoff format not confirmed yet
    } else if (e.kind === "tracon") {
      groups.tracon.push(e);
    } else if (e.kind === "tower" && myKind === "tracon" && includeTowers) {
      if (towerScope === "facility" || myAirports.has(e.facilityId)) groups.tower.push(e);
    }
  }

  // A tower only cares about the TRACON positions that cover its airport.
  if (myKind === "tower") {
    const covering = groups.tracon.filter((e) => e.areaId && areaAirports(myStars, e.areaId).has(mine.facility.id));
    if (covering.length) groups.tracon = covering;
  }

  const sortGroup = (g) => g.sort((a, b) => {
    if (a.kind === "center") return (parseInt(a.tcp.slice(centerPrefix.length), 10) || 0) - (parseInt(b.tcp.slice(centerPrefix.length), 10) || 0) || a.tcp.localeCompare(b.tcp);
    return tcpSortKey(a.tcp).localeCompare(tcpSortKey(b.tcp));
  });

  const seen = new Set();
  const entries = [];
  for (const g of groupOrder) {
    for (const e of sortGroup(groups[g] || [])) {
      if (seen.has(e.tcp)) continue;
      seen.add(e.tcp);
      entries.push({ label: e.tcp, text: e.tcp, sub: e.name, group: g, callsign: e.callsign });
    }
  }
  return { me: meInfo, entries };
}

/** Find your entry in the feed: same primary position, logged in within 3 minutes of CRC's log. */
function findMe(feed, positionId, startedAt) {
  const cands = (feed?.controllers || []).filter(
    (c) => c.primaryPositionId === positionId || (c.positions || []).some((p) => p.positionId === positionId && p.isPrimary),
  );
  if (!startedAt) return cands.length === 1 ? cands[0] : null;
  let best = null, bestDt = Infinity;
  for (const c of cands) {
    const dt = Math.abs(Date.parse(c.loginTime) - startedAt);
    if (dt < bestDt) { best = c; bestDt = dt; }
  }
  return bestDt <= 3 * 60 * 1000 ? best : null;
}

/** Position id for a callsign like SAN_TWR (test mode). */
function positionIdForCallsign(artcc, callsign) {
  const idx = indexArtcc(artcc);
  const want = String(callsign || "").trim().toUpperCase();
  for (const [id, { p }] of idx.positions) if ((p.callsign || "").toUpperCase() === want) return id;
  return null;
}

module.exports = { buildRoster, findMe, positionIdForCallsign, indexArtcc, positionKind };
