# CRC Macros for Stream Deck

Stream Deck keys and dials for controlling on VATSIM with **CRC**. Each key brings CRC's STARS window to the front and types a STARS command for you: a handoff to the TCP picked on a dial, a point out, `*T`, RUN DOWN, the number pad, or anything else you set.

- **No AutoHotKey.** No keyboard hooks and no background typing process. A tiny helper runs only when you press a key, types with the same Windows API that BarRaider SuperMacro uses, and exits. It doesn't trip game anti-cheat.
- **Never types into the wrong app.** If CRC's STARS window isn't open, nothing is typed and the dial's strip says so.
- **The handoff dial fills itself.** It reads where you're logged in from CRC's own files and who's online from the public vNAS feed, so the dial always holds the TCPs around you.

Built for a Stream Deck + XL (keys, dials, touch strip). The keys work on any Stream Deck.

## The actions

| Action | What it does |
|---|---|
| **TCP Selector** (dial) | Rotate to pick a handoff TCP; press to type it; tap the strip to go back to the first one. The strip shows the TCP, the position name (e.g. "Consolidated (Getty)") and its neighbours. |
| **HO** (key) | Types the TCP selected on the dial, e.g. `6G`. The key shows which one. |
| **PO** (key) | Same, followed by `*` for a point out, e.g. `5W*`. |
| **Type in STARS** (key) | Types a fixed text set on the key, e.g. `*T`, `{SPACE}V`, `7`, `{ENTER}`, or `{SHIFT+F3}` for RUN DOWN. Optional label, up to two lines. |
| **Type in Current Window** (key) | Same as Type in STARS, but types into whatever window has focus and doesn't switch to STARS first. Use it for other apps, or when STARS is already focused. |

All keys except **Type in Current Window** first bring CRC's STARS window to the front. All keys use white text on the same navy background.

### Typing syntax

Text is typed as-is. `*` is Shift+8, and letters are sent unshifted, the same as SuperMacro's `{{G}}`; CRC upper-cases them anyway. Special keys go in braces:

| Token | Key |
|---|---|
| `{ENTER}` `{ESC}` `{TAB}` `{SPACE}` `{BACKSPACE}` | as named |
| `{F1}` … `{F12}` | function keys |
| `{UP}` `{DOWN}` `{LEFT}` `{RIGHT}` `{HOME}` `{END}` `{PGUP}` `{PGDN}` `{INSERT}` `{DELETE}` | navigation |
| `{SHIFT+F3}` `{CTRL+A}` `{ALT+X}` `{ALT+SHIFT+X}` | with modifiers |

Coming from SuperMacro: `{{SHIFT}{F3}}` becomes `{SHIFT+F3}`, `{{SPACE}}{{V}}` becomes `{SPACE}V`, `{{Enter}}` becomes `{ENTER}`, and `{{SHIFT}{8}}{{T}}` becomes `*T`.

## Handoff dial: Auto mode

In **Auto** mode the TCP Selector fills itself with the TCPs online around the position you're working in CRC, and updates as positions open and close.

| You're on | The dial shows |
|---|---|
| **Tower** (e.g. SAN_TWR) | TRACON positions whose area covers your airport, then Center sectors |
| **TRACON** (e.g. SAN_W_APP) | Other positions online in your TRACON, then towers at the airports in your area, then Center sectors |
| **Center** | Your manual list (Center handoff formats aren't automated yet) |

- **Only staffed positions appear.** A TCP consolidated under another position stays hidden: 5W doesn't appear while Getty (6G) covers it, and shows up as soon as someone opens it.
- **Left out:** observers, your own TCPs, and the TCPs you're covering. A TCP held by two people (e.g. Center top-down on Getty) is listed once.
- **Not included yet:** other STARS facilities (e.g. NZY or RIV from SCT), because their typed handoff format still needs confirming.
- **Center sectors** are typed as a prefix plus the sector, `C25` by default.
- **Selection:** your selected TCP stays selected when the list changes, as long as it's still online. When positions open or close, the strip flashes `+5W ONLINE` / `6G OFFLINE`.

| Status line | Meaning |
|---|---|
| `AUTO · SAN_TWR` | Connected as a controller; list is live |
| `OBS · SAN_TWR` | Connected as an observer; list is live (handy for testing) |
| `TEST · SAN_W_APP` | Test mode is pretending you're on that position |
| `FEED OFFLINE · …` | The live feed hasn't answered recently; showing the last good list |
| `MANUAL · …` | Using your manual list, with the reason: `CRC closed`, `not connected`, `Sweatbox1`, `FEED OFFLINE`, or a Center callsign |

**Where the data comes from**

- **Where you are:** CRC's own files. The plugin finds your last `Starting client session with profile …` and `Starting session … position <id>, role "…"` / `Ending server session` lines in `%LOCALAPPDATA%\CRC\Logs\Log*.txt`. It gets the ARTCC from `%LOCALAPPDATA%\CRC\Profiles\<profile>.json`, then loads that ARTCC's data from `%LOCALAPPDATA%\CRC\ARTCCs\<ARTCC>.json`. Nothing is hard-coded to one ARTCC.
- **Who's online:** the public vNAS live controller feed (`https://live.env.vnas.vatsim.net/data-feed/controllers.json`), checked every 15 seconds while a CRC Macros dial or key is on screen.

The plugin doesn't wait for anything to happen in CRC. Every check works out the current state from the logs again, so restarting Stream Deck or the plugin, or switching profiles mid-session, just works. A session that started before midnight is found in the previous day's log. If CRC isn't running, the last session is treated as over.

## Settings

**TCP Selector, HO and PO:** click any of them in the Stream Deck app. The panel shows what the plugin currently sees.

- **Mode:** Auto or Manual.
- **Auto options:**
  - Tower TCPs when you're on a TRACON position: towers in your area, or every tower in your TRACON.
  - Center sectors, and the Center prefix.
  - **Pinned TCPs:** always on the dial in Auto mode.
  - **Test as position:** pretend to be a callsign such as `SAN_TWR`, to test without connecting. This only changes where you are; who's online still comes from the live feed.
- **Manual list:** one TCP per line, in dial order. `6G` types 6G. `Getty=6G` shows "Getty" and types 6G. It's used in Manual mode, and whenever Auto can't work.
- **Typing:**
  - **CRC window to bring to the front:** matched by title. The default `STARS` matches e.g. `CRC : 1 : STARS : SBA-1S`. Leave it empty to type into whatever has focus. With several STARS windows open, the most recently used one wins.
  - **Go back to the first TCP** after each handoff.
  - **Delay between keystrokes:** 10 ms by default.

**Type in STARS / Type in Current Window:** click the key to set what it types, and optionally a label.

## Install

Download `CRC-Macros.streamDeckPlugin` from the latest [GitHub Release](../../releases/latest) and double-click it.

Every push to `main` is also built and tested by GitHub Actions on a Windows runner (`.github/workflows/build.yml`); the package is attached to each run as the `CRC-Macros` artifact.

To release a version, tag and push: `git tag v0.2.0; git push origin v0.2.0`. The workflow builds, tests and publishes the Release.

**Versions are never edited by hand.** `manifest.json` keeps the placeholder `0.0.0.0`; `build.ps1` writes `<latest v* tag>.<UTC stamp yyDDDHHmm>` into the packaged copy only, e.g. `v0.2.0` built 2026-12-10 12:01 UTC → `0.2.0.263441201`. The stamp always increases, so every build installs over the previous one, and a release is newer than anything built before it. Versions stay `0.x` until the first public release, `v1.0.0`.

To build locally instead:

```powershell
.\build.ps1
```

Then double-click `CRC-Macros.streamDeckPlugin`. In Stream Deck 7, the TCP Selector is under the **Dials** tab of the actions list, and the keys are under **Keys** → **CRC Macros**.

Requirements:
- Windows 10/11.
- Stream Deck 6.5 or later. The plugin uses the Node.js 24 runtime that ships with Stream Deck.
- The .NET Framework 4.x C# compiler that comes with Windows, which `build.ps1` uses.

## Tests

```powershell
& "$env:APPDATA\Elgato\StreamDeck\NodeJS\24.22.1\node.exe" --test test/*.test.js
```

`test/typer.test.js` runs the real `typer.exe` with `--dry`, which prints the key events instead of sending them, so build first. The fixtures are the ZLA ARTCC data and a real vNAS feed snapshot with names and CIDs removed.

## How it works

- `bin/plugin.js`: Stream Deck wiring. Talks to Stream Deck over its local WebSocket, and runs a 5-second tick while an action is visible.
- `bin/render.js`: draws the key images and the touch strip as complete SVG images.
- `bin/engine.js`: decides what's on the dial (the auto list or the manual fallback), the selection, and the status line.
- `bin/crc.js`: reads CRC's logs, profiles and ARTCC data, and checks whether CRC.exe is running.
- `bin/roster.js`: pure logic that turns the ARTCC data and the live feed into the ordered TCP list.
- `src/typer.cs` → `bin/typer.exe`: the helper the plugin runs on each key press. If asked, it brings the matching CRC window to the front, then types the text with the Win32 `SendInput` API and exits. Exit codes: `2` means no matching CRC window, `3` means it couldn't focus the window; in both cases nothing was typed.
- `pi/settings.html`: settings for the dial, HO and PO. `pi/type.html`: settings for the two typing keys.
- `layouts/strip.json`: the touch strip, a single full-size image (`canvas`) that the plugin redraws in one piece.

## Troubleshooting

- **Errors:** the plugin writes them to `crcmacros.log` in its install folder (`%APPDATA%\Elgato\StreamDeck\Plugins\com.ryanstalets.crcmacros.sdPlugin`).
- **`NO CRC STARS WINDOW` / `CAN'T FOCUS CRC` on the strip:** the key typed nothing. Open a STARS display in CRC, or change the window title under **Typing**.
- **The touch strip only shows "TCP Selector (dial)" and a small icon:** Stream Deck is using its default strip layout for that dial. This happened once, after Stream Deck rejected a layout with overlapping elements; it kept the default for that dial slot until it was restarted. Quit Stream Deck from the tray icon and start it again, or drag a fresh **TCP Selector** onto the dial.
- **The deck shows something different from the Stream Deck app** (stale copies after moving the dial, or a new TCP over an old position name): the Stream Deck + XL hardware didn't reliably redraw a strip made of separate text elements.
  - Since 2.1.0 the strip is one full-size image, replaced in one piece.
  - The plugin also re-sends the strip 0.4 s and 1.5 s after a dial appears, and forces a full redraw every 30 s.
  - The Stream Deck app's preview isn't proof; check the deck itself.
- **A build doesn't install ("already installed"):** Stream Deck refuses a package whose version isn't higher than the installed one. Every build gets a newer UTC stamp, so this means the base went down: either the tag isn't in your clone (`git fetch --tags`), or the installed copy came from a higher version line.
