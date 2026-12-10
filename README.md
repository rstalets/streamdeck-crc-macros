# TCP Handoff — Stream Deck plugin

Pick a handoff TCP with a Stream Deck + dial, then type it with one key. Built for VATSIM controlling in CRC, without AutoHotKey (no keyboard hooks and no background typing process, so it doesn't trip game anti-cheat).

In **Auto** mode the dial fills itself with the TCPs that are online around the position you're working in CRC, and updates as positions open and close.

## Controls

| Control | Action |
|---|---|
| **TCP Selector** dial: rotate | Step through the TCPs (wraps around) |
| **TCP Selector** dial: press | Type the selected TCP |
| **TCP Selector** strip: tap | Jump back to the first TCP |
| **HO** key | Type the selected TCP (the key shows which one) |
| **PO** key | Type the selected TCP followed by `*` for a point out, e.g. `5W*` |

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
- **Typing:** go back to the first TCP after each handoff; delay between keystrokes (default 10 ms).

## Install

```powershell
.\build.ps1
```

Then double-click `TCP-Handoff.streamDeckPlugin`. In Stream Deck 7, dial actions are under the **Dials** tab of the actions list; the HO and PO keys are under **Keys**.

Requirements: Windows 10/11, Stream Deck 6.5+ (it uses the Node.js 24 runtime that ships with Stream Deck), and the .NET Framework 4.x C# compiler that comes with Windows (used by `build.ps1`).

## Tests

```powershell
& "$env:APPDATA\Elgato\StreamDeck\NodeJS\24.22.1\node.exe" --test test/*.test.js
```

Fixtures are the ZLA ARTCC data and a real vNAS feed snapshot with names and CIDs removed.

## How it works

- `bin/plugin.js`: Stream Deck wiring. Talks to Stream Deck over its local WebSocket, draws the touch strip and key images, and runs a 5-second tick while an action is visible.
- `bin/engine.js`: decides what's on the dial (auto list or manual fallback), the selection, and the status line.
- `bin/crc.js`: reads CRC's logs, profiles and ARTCC data; checks whether CRC.exe is running.
- `bin/roster.js`: pure logic that turns ARTCC data + the live feed into the ordered TCP list.
- `src/typer.cs` → `bin/typer.exe`: a tiny helper the plugin runs on each handoff. It types the text into the focused window with the Win32 `SendInput` API (the same API BarRaider SuperMacro uses), then exits.
- `pi/settings.html`: the settings panel. `layouts/strip.json`: the touch strip layout.

## Troubleshooting

- **Errors:** the plugin writes them to `tcphandoff.log` in its install folder (`%APPDATA%\Elgato\StreamDeck\Plugins\com.local.tcphandoff.sdPlugin`).
- **The touch strip only shows "TCP Selector (dial)" and a small icon:** Stream Deck is using its default strip layout for that dial. This happened once after a layout that Stream Deck rejected was installed; Stream Deck kept the default for that dial slot until restarted. Quit Stream Deck from the tray icon and start it again, or drag a fresh **TCP Selector** onto the dial. `test/layout.test.js` checks the layout against the rules Stream Deck enforces (inside 200×100, no overlapping elements on the same zOrder) so it doesn't happen again.
- **Moving the dial leaves a stale copy on the hardware strip** (the app looks right, the deck doesn't): the layout needs a full-size background element under everything, like Elgato's own layouts. Without it the deck kept the old pixels in the section the dial left. `layouts/strip.json` starts with one (`imgs/strip-bg.svg`), and the layout test checks it's there. The plugin also re-sends the strip 0.4 s and 1.5 s after a dial appears, and forces a full redraw every 30 s, because the deck could miss the very first update to a newly placed dial.
- **Changes don't install:** Stream Deck skips an install whose version matches the installed one. Bump `Version` in `manifest.json` before rebuilding.
