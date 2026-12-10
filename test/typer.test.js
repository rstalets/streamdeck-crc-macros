// Runs the real bin/typer.exe with --dry, which prints the key events instead of sending them.
// Build it first with build.ps1 (these tests are skipped if it isn't there).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const TYPER = path.join(__dirname, "..", "com.ryanstalets.crcmacros.sdPlugin", "bin", "typer.exe");
const built = fs.existsSync(TYPER);
const NAMES = { 10: "SHIFT", 11: "CTRL", 12: "ALT", "0D": "ENTER", 72: "F3", 38: "8" };

function keys(text) {
  const out = execFileSync(TYPER, ["--dry", text], { encoding: "utf8" });
  return out.trim().split(/\r?\n/).filter(Boolean).map((l) => {
    const [vk, dir] = l.split(" ");
    const name = NAMES[vk] || String.fromCharCode(parseInt(vk, 16));
    return `${name}${dir === "down" ? "↓" : "↑"}`;
  }).join(" ");
}

test("RUN DOWN {SHIFT+F3} matches SuperMacro's {{SHIFT}{F3}}", { skip: !built }, () => {
  assert.equal(keys("{SHIFT+F3}"), "SHIFT↓ F3↓ F3↑ SHIFT↑");
});

test("*T and *J: Shift+8, then the letter unshifted", { skip: !built }, () => {
  assert.equal(keys("*T"), "SHIFT↓ 8↓ 8↑ SHIFT↑ T↓ T↑");
  assert.equal(keys("*J"), "SHIFT↓ 8↓ 8↑ SHIFT↑ J↓ J↑");
});

test("TCPs and point outs", { skip: !built }, () => {
  assert.equal(keys("6G"), "6↓ 6↑ G↓ G↑");
  assert.equal(keys("5W*"), "5↓ 5↑ W↓ W↑ SHIFT↓ 8↓ 8↑ SHIFT↑");
});

test("other tokens and combos", { skip: !built }, () => {
  assert.equal(keys("{F3}{ENTER}"), "F3↓ F3↑ ENTER↓ ENTER↑");
  assert.equal(keys("{CTRL+A}"), "CTRL↓ A↓ A↑ CTRL↑");
  // Not a key name: typed literally, braces and all.
  assert.match(keys("{XY}"), /^SHIFT↓ .↓ .↑ SHIFT↑ X↓ X↑ Y↓ Y↑ SHIFT↓ .↓ .↑ SHIFT↑$/);
});
