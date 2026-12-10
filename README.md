# CRC Macros — Stream Deck plugin

Stream Deck macros for VATSIM controlling in CRC: pick a handoff TCP with a Stream Deck + dial and type it with one key, plus keys for any fixed STARS command (`*T`, `*J`, RUN DOWN…). Every key brings CRC's STARS window to the front before typing. No AutoHotKey (no keyboard hooks and no background typing process, so it doesn't trip game anti-cheat).

The plugin's internal ID is still `com.local.tcphandoff` (from when it was called "TCP Handoff"), so keys and dials placed with older versions keep working.

In **Auto** mode the dial fills itself with the TCPs that are online around the position you're working in CRC, and updates as positions open and close.

## Controls

| Control | Action |
|---|---|
| **TCP Selector** dial: rotate | Step through the TCPs (wraps around) |
| **TCP Selector** dial: press | Type the selected TCP |
| **TCP Selector** strip: tap | Jump back to the first TCP |
| **HO** key | Type the selected TCP (the key shows which one) |
| **PO** key | Type the selected TCP followed by `*` for a point out, e.g. `5W*` |
| **Type in STARS** key | Type a fixed text set on the key (white text on the same navy as HO/PO), e.g. `*T`, `*J`, or `{SHIFT+F3}` for RUN DOWN. Optional label (two lines allowed) |
| **Type in Current Window** key | Same as Type in STARS, but types into whatever window has focus without switching to STARS first (for other apps, or when STARS is already focused) |

All of these keys except **Type in Current Window** first bring CRC's STARS window to the front (see **Typing** under Settings).

The touch strip shows a status line, the selected TCP, the position name (e.g. "Consolidated (Getty)"), and the TCPs on either side. When a TCP comes online or the selected one goes offline, the status line flashes `+5W ONLINE` / `6G OFFLINE`.

## Auto mode

| You're on | The dial shows |
|---|---|
| **Tower** (e.g. SAN_TWR) | TRACON positions whose area covers your airport, then Center sectors |
| **TRACON** (e.g. SAN_W_APP) | Other positions online in your TRACON, then towers at the airports in your area, then Center sectors |
| **Center** | Your manual list (Center handoff formats aren't automated yet) |

- Only positions someone is actually working appear. TCPs that are consolidated under another position stay hidden: 5W doesn't appear while Getty (6G) covers it, and appears as soon as someone opens it.
- Observers, your own TCPs, and the TCPs you're covering are left out. A TCP held by two people (e.g. Center top-down on Getty) is listed once.
- Other STARS facilities (e.g. NZY, RIV from SCT) aren't included yet; their typed handoff format still needs confirming.
- Center sectors are typed as prefix + sector, `C25` by default.
- Your selected TCP stays selected when the list changes, as long as it's still online.

**Status line**

| Status | Meaning |
|---|---|
| `AUTO · SAN_TWR` | Connected as a controller; list is live |
| `OBS · SAN_TWR` | Connected as an observer; list is live (handy for testing) |
| `TEST · SAN_W_APP` | Test mode is pretending you're on that position |
| `FEED OFFLINE · …` | The live feed hasn't answered recently; showing the last good list |
| `MANUAL · …` | Using your manual list, with the reason: `CRC closed`, `not connected`, `Sweatbox1`, `FEED OFFLINE`, or a Center callsign |

### Where the data comes from

- **Where you are:** CRC's own files. The plugin reads `%LOCALAPPDATA%\CRC\Logs\Log*.txt` for the last `Starting client session with profile …` and `Starting session … position <id>, role "…"` / `Ending server session` lines, reads the ARTCC from `%LOCALAPPDATA%\CRC\Profiles\<profile>.json`, and loads that ARTCC's data from `%LOCALAPPDATA%\CRC\ARTCCs\<ARTCC>.json`. Nothing is hard-coded to ZLA.
- **Who's online:** the public vNAS live controller feed (`https://live.env.vnas.vatsim.net/data-feed/controllers.json`), every 15 seconds while a TCP dial or key is on screen.

Nothing waits for a CRC event: every check re-derives the current state from the logs, so restarting Stream Deck or the plugin, or switching profiles, mid-session just works. Sessions that started before midnight are found in the previous day's log, and if CRC isn't running the last session is treated as over.

## Settings

Click the dial or either key in the Stream Deck app. The panel shows what the plugin currently sees.

- **Mode:** Auto or Manual.
- **Auto options:** include tower TCPs on TRACON (towers in your area or every tower in your TRACON), include Center sectors, the Center prefix, **pinned TCPs** (always on the dial in Auto), and **test as position** (pretend to be a callsign such as `SAN_TWR`, so you can test without connecting).
- **Manual list:** one per line, in dial order. `6G` types 6G; `Getty=6G` shows "Getty" and types 6G. Special keys: `{ENTER}` `{SPACE}` `{TAB}` `{ESC}` `{BACKSPACE}` `{F1}`–`{F12}`. `*` is typed as Shift+8. Letters are sent unshifted, the same as SuperMacro's `{{G}}`. Used in Manual mode and whenever Auto can't work.
- **Typing:** first bring a CRC window to the front, matched by title (default `STARS`, which matches e.g. `CRC : 1 : STARS : SBA-1S`; empty = type into whatever has focus); go back to the first TCP after each handoff; delay between keystrokes (default 10 ms).

  With a title set, HO/PO find the most recently used visible CRC.exe window whose title contains it and focus it before typing. If there is no such window, or it can't be brought to the front, **nothing is typed** and the strip shows `NO CRC STARS WINDOW` / `CAN'T FOCUS CRC`, so keystrokes never land in another app (like a game).

## Install

```powershell
.\build.ps1
```

Then double-click `CRC-Macros.streamDeckPlugin`. In Stream Deck 7, dial actions are under the **Dials** tab of the actions list; the HO and PO keys are under **Keys**.

Requirements: Windows 10/11, Stream Deck 6.5+ (it uses the Node.js 24 runtime that ships with Stream Deck), and the .NET Framework 4.x C# compiler that comes with Windows (used by `build.ps1`).

## Tests

```powershell
& "$env:APPDATA\Elgato\StreamDeck\NodeJS\24.22.1\node.exe" --test test/*.test.js
```

`test/typer.test.js` runs the real `typer.exe` with `--dry` (prints the key events instead of sending them), so build first. Fixtures are the ZLA ARTCC data and a real vNAS feed snapshot with names and CIDs removed.

## How it works

- `bin/plugin.js`: Stream Deck wiring. Talks to Stream Deck over its local WebSocket and runs a 5-second tick while an action is visible.
- `bin/render.js`: draws the key images and the touch strip as complete SVG images.
- `bin/engine.js`: decides what's on the dial (auto list or manual fallback), the selection, and the status line.
- `bin/crc.js`: reads CRC's logs, profiles and ARTCC data; checks whether CRC.exe is running.
- `bin/roster.js`: pure logic that turns ARTCC data + the live feed into the ordered TCP list.
- `src/typer.cs` → `bin/typer.exe`: a tiny helper the plugin runs on each handoff. It optionally brings the matching CRC window to the front, then types the text with the Win32 `SendInput` API (the same API BarRaider SuperMacro uses), then exits.
- `pi/settings.html`: the settings panel. `layouts/strip.json`: the touch strip layout, which is a single full-size image (`canvas`) that the plugin redraws in one piece.

## Troubleshooting

- **Errors:** the plugin writes them to `tcphandoff.log` in its install folder (`%APPDATA%\Elgato\StreamDeck\Plugins\com.local.tcphandoff.sdPlugin`).
- **The touch strip only shows "TCP Selector (dial)" and a small icon:** Stream Deck is using its default strip layout for that dial. This happened once after Stream Deck rejected a layout (overlapping elements); it kept the default for that dial slot until restarted. Quit Stream Deck from the tray icon and start it again, or drag a fresh **TCP Selector** onto the dial.
- **The deck shows something different from the Stream Deck app** (stale copies after moving the dial, or a new TCP over an old position name): the Stream Deck + XL hardware didn't reliably redraw a strip made of separate text elements. Since 2.1.0 the strip is one full-size image that's replaced in one piece, which fixed both on the device. The plugin also re-sends the strip 0.4 s and 1.5 s after a dial appears, and forces a full redraw every 30 s. The Stream Deck app's preview isn't proof; check the deck itself.
- **Changes don't install:** Stream Deck skips an install whose version matches the installed one. Bump `Version` in `manifest.json` before rebuilding.
