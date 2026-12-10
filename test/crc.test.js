"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseLogs } = require("../com.ryanstalets.crcmacros.sdPlugin/bin/crc");

const L = (t, msg) => `2026-12-09 ${t}.000 -06:00 [INF] ${msg}`;
const STARTUP = L("19:59:33", "CRC version 2.18.3 starting up");
const PROFILE = L("19:59:54", "Starting client session with profile KSAN - STARS (3a3b168f-bc5b-462d-a65d-4991ec32c1be)");
const OBS = L("20:00:02", 'Starting session, environment Live, position 01G8Z391S13QG3767EMHP9SWEA, role "Observer", rating "Student2"');
const CTRL = L("20:00:54", 'Starting session, environment Live, position 01G8Z391S13QG3767EMHP9SWEA, role "Controller", rating "Student2"');
const END = L("21:59:25", "Ending server session");
const NOISE = L("21:00:00", "Configuration Item Received: CP1 at A");

test("controlling: newest session start wins (observer -> controller)", () => {
  const s = parseLogs([[STARTUP, PROFILE, OBS, END, CTRL, NOISE].join("\n")]);
  assert.equal(s.onPosition, true);
  assert.equal(s.role, "Controller");
  assert.equal(s.positionId, "01G8Z391S13QG3767EMHP9SWEA");
  assert.equal(s.environment, "Live");
  assert.equal(s.profileId, "3a3b168f-bc5b-462d-a65d-4991ec32c1be");
  assert.equal(s.profileName, "KSAN - STARS");
  assert.equal(new Date(s.startedAt).toISOString(), "2026-12-10T02:00:54.000Z");
});

test("observing counts as on position", () => {
  const s = parseLogs([[STARTUP, PROFILE, OBS, NOISE].join("\n")]);
  assert.equal(s.onPosition, true);
  assert.equal(s.role, "Observer");
});

test("disconnected: an end after the start means off position", () => {
  const s = parseLogs([[STARTUP, PROFILE, CTRL, NOISE, END].join("\n")]);
  assert.equal(s.onPosition, false);
  assert.equal(s.profileId, "3a3b168f-bc5b-462d-a65d-4991ec32c1be"); // CRC still has the profile open
});

test("CRC restarted (crash, no end line): off position, old profile not reused", () => {
  const s = parseLogs([[STARTUP, PROFILE, CTRL, NOISE, STARTUP].join("\n")]);
  assert.equal(s.onPosition, false);
  assert.equal(s.profileId, null);
});

test("session started yesterday: found in the older log file", () => {
  const yesterday = [STARTUP, PROFILE, CTRL].join("\n");
  const today = [NOISE, NOISE].join("\n");
  const s = parseLogs([yesterday, today]);
  assert.equal(s.onPosition, true);
  assert.equal(s.profileName, "KSAN - STARS");
});

test("no logs: off position", () => {
  assert.equal(parseLogs([]).onPosition, false);
  assert.equal(parseLogs([""]).onPosition, false);
});

test("sweatbox environment is reported", () => {
  const s = parseLogs([[STARTUP, PROFILE, CTRL.replace("Live", "Sweatbox1")].join("\n")]);
  assert.equal(s.environment, "Sweatbox1");
});

test("handles CRLF line endings", () => {
  const s = parseLogs([[STARTUP, PROFILE, CTRL].join("\r\n")]);
  assert.equal(s.onPosition, true);
});
