# CRC Macros

Stream Deck plugin (`com.ryanstalets.crcmacros`) for VATSIM controlling in CRC. Keys focus CRC's STARS window and type commands; a dial picks handoff TCPs, auto-filled from CRC's files plus the vNAS live feed. See README.md for user-facing behaviour.

Keystrokes come only from `typer.exe`, which runs once per key press and exits.

## Working on the project

- **Work on a feature branch, never on `main`** (repo `rstalets/streamdeck-crc-macros`). Push the branch and open a pull request into `main`; CI builds and tests every PR. Don't push to `main` directly.
- **Never create or push a release tag (`v*`) unless the owner asks for that release.** A pushed tag publishes a GitHub Release. Merging a PR doesn't mean it's time to release.
- **Don't add status, progress or history to this file or the README.** Put each change's story in its commit message.

## Docs

- **README.md is for people installing the plugin.** Keep it in plain language, with install-from-Releases steps and a short developer section at the end. Leave out internal history such as old names or IDs.
- **CLAUDE.md is for working on the code.**

## Layout

- `com.ryanstalets.crcmacros.sdPlugin/`: the plugin as installed. The folder name must equal the manifest `UUID` + `.sdPlugin`.
  - `bin/plugin.js`: Stream Deck WebSocket wiring and rendering.
  - `bin/engine.js`: auto/manual list, status, and one selection per selector id (`knob:<n>`, or `key:<context>` for an HO/PO button with its own TCP).
  - `bin/controls.js`: which selector a dial or HO/PO button uses; short vs long press (pure).
  - `bin/crc.js`: CRC logs, profiles, ARTCC data.
  - `bin/roster.js`: ARTCC data + feed → ordered TCP list (pure).
  - `bin/render.js`: SVG key and strip images.
  - `pi/`: property inspectors. `layouts/strip.json`: the touch strip.
- `src/typer.cs`: source for `bin/typer.exe` (a build output, gitignored).
- `test/`: `node:test` suites. `test/fixtures/` holds the ZLA ARTCC data and a scrubbed vNAS feed snapshot.

## Build, test, install

Node isn't on PATH; use the one bundled with Stream Deck. Plain PowerShell has scripts disabled, so call scripts with `-ExecutionPolicy Bypass` (the PowerShell tool can run `.\build.ps1` directly).

```powershell
.\build.ps1                                                                          # typer.exe + CRC-Macros.streamDeckPlugin
& "$env:APPDATA\Elgato\StreamDeck\NodeJS\24.22.1\node.exe" --test (Get-ChildItem test\*.test.js).FullName
```

Build before testing: `test/typer.test.js` runs the real `typer.exe --dry`.

To install a local build, run `Start-Process .\CRC-Macros.streamDeckPlugin` in the user's terminal (`run_in_terminal`). To install a release, first download it with `gh release download vX.Y.Z --repo rstalets/streamdeck-crc-macros`. Stream Deck then shows an Install dialog that someone has to click. Never copy files into `%APPDATA%\Elgato\StreamDeck` from this app: its writes there are virtualized and Stream Deck won't see them. Anything that must write Stream Deck files goes through the user's terminal.

## Release rules

- **Releases come from CI, not this machine.** `.github/workflows/build.yml` builds and tests on `windows-latest` for every push and PR. A `v*` tag also publishes a GitHub Release with `CRC-Macros.streamDeckPlugin` attached. Local `build.ps1` is for trying a change on the deck before releasing.
- **Never edit `Version` in `manifest.json`.** It stays `"Version": "0.0.0.0"` (a test guards this). `build.ps1` writes `<latest v* tag>.<UTC yyDDDHHmm>` into the packaged copy only, e.g. `0.2.0.263441201`. `-Base x.y.z` overrides the tag part. The stamp keeps every build newer than the last.
- **Stream Deck won't install a lower version** (it logs `AlreadyInstalled`). Versions are `0.x` until the first public release, `v1.0.0`. Never create a tag that sorts below the installed version.
- **Keep `manifest.json` UTF-8 without a BOM.** Windows PowerShell 5.1 `Set-Content -Encoding utf8` adds one. Use `[IO.File]::WriteAllText($f, $t, (New-Object Text.UTF8Encoding $false))` or edit the file directly.
- **Changing the plugin UUID or any action UUID orphans every placed key.** Don't do it casually.
- **Ask before installing or restarting Stream Deck if the owner might be on position.** Installing restarts the plugin.

## Stream Deck + XL quirks (learned on the hardware)

- **Check the physical deck, not the app.** The Stream Deck app's preview isn't proof of what the deck shows; ask the owner what the deck shows.
- **The touch strip is a single full-size pixmap (`canvas`), redrawn as one SVG on every update.** Separate text items half-updated on the device, and moved dials left stale pixels. Don't go back to multi-item layouts.
- **Overlapping layout items are rejected.** Items on the same `zOrder` that overlap make Stream Deck reject the whole layout. After a rejection, that dial slot kept the default layout until Stream Deck restarted. `test/layout.test.js` guards this.
- **Don't call `setFeedbackLayout` with the manifest's own layout.** It broke the strip.
- **Re-send the strip after `willAppear`.** The device can miss the first update to a newly placed or moved dial. The plugin re-sends at 0.4 s and 1.5 s, and forces a redraw every 30 s.
- **Dial (Encoder) actions are under the Dials tab** in Stream Deck 7's actions list, not Keys.
- **Global settings can't be carried across a UUID change.** They're stored encrypted in the registry (HKCU `Software\Elgato Systems GmbH\StreamDeck`), keyed by the plugin UUID. Per-action settings live in the profile `manifest.json` files under `ProfilesV3`.

## typer.exe

`typer.exe [--dry] "<text>" [delayMs] [focusTitle]`

- **focusTitle:** focus the most recently used visible `CRC.exe` window whose title contains this text (default `STARS`), then type.
- **Exit codes:** `2` means no matching window and `3` means it couldn't focus the window. In both cases nothing was typed. Never type when focusing fails.
- **Tokens:** `{ENTER}`, `{F3}`, `{SHIFT+F3}`, `{CTRL+A}`, etc. `*` is Shift+8. Letters are sent unshifted, matching SuperMacro's `{{G}}`.
- **--dry:** prints the key events instead of sending them. Use it for tests; don't type into the owner's windows to test.

## Auto mode

- **Re-derive state on every check; never wait for a CRC event.** The plugin scans `%LOCALAPPDATA%\CRC\Logs\Log*.txt` backwards, across days, for the last session start or end line. It gets the ARTCC from the profile file named in the log, and checks that `CRC.exe` is running. This is what makes restarts and profile switches mid-session work.
- **Observer sessions count as on position.** The owner tests while observing.
- **Test mode ("Test as position") only changes your position.** Who's online still comes from the live feed.
- **Other STARS facilities are left out.** `roster.js` skips positions in other STARS facilities, e.g. NZY or RIV when you're at SCT.
- **Center positions fall back to the manual list.** The ERAM handoff format isn't automated. Confirm typing formats with the owner before automating either.
