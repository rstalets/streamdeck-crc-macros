# TCP Handoff — Stream Deck plugin

Pick a handoff TCP with a Stream Deck + dial, then type it with one key. Built for VATSIM controlling in CRC, without AutoHotKey (no keyboard hooks and no background process, so it doesn't trip game anti-cheat).

## What it does

| Control | Action |
|---|---|
| **TCP Selector** dial: rotate | Step through your TCP list (wraps around). The touch strip shows the selection and its neighbours. |
| **TCP Selector** dial: press | Type the selected TCP |
| **TCP Selector** strip: tap | Jump back to the first TCP |
| **HO** key | Type the selected TCP (the key shows which one) |
| **PO** key | Type the selected TCP followed by `*` for a point out, e.g. `5W*` |

Settings (click either action in the Stream Deck app):

- **Handoff TCPs**: one per line, in dial order. `6G` shows and types 6G; `Getty=6G` shows "Getty" and types 6G. Special keys: `{ENTER}` `{SPACE}` `{TAB}` `{ESC}` `{BACKSPACE}` `{F1}`–`{F12}`. `*` is typed as Shift+8. Letters are sent unshifted, the same as SuperMacro's `{{G}}`.
- **Go back to the first TCP after each handoff**
- **Delay between keystrokes** (default 10 ms)

The list and current selection are shared by every dial, HO key and PO key, and survive restarts.

## Install

```powershell
.\build.ps1
```

Then double-click `TCP-Handoff.streamDeckPlugin`. In Stream Deck 7, dial actions are under the **Dials** tab of the actions list; the HO and PO keys are under **Keys**.

Requirements: Windows 10/11, Stream Deck 6.5+ (it uses the Node.js 24 runtime that ships with Stream Deck), and the .NET Framework 4.x C# compiler that comes with Windows (used by `build.ps1`).

## How it works

- `com.local.tcphandoff.sdPlugin/bin/plugin.js`: the plugin. It talks to Stream Deck over its local WebSocket, tracks the selected TCP, draws the touch strip and the HO key image, and saves settings to Stream Deck's global settings.
- `src/typer.cs` → `bin/typer.exe`: a tiny helper the plugin runs on each handoff. It types the text into the focused window with the Win32 `SendInput` API (the same API BarRaider SuperMacro uses), then exits.
- `com.local.tcphandoff.sdPlugin/pi/settings.html`: the settings panel.
- `com.local.tcphandoff.sdPlugin/layouts/dial.json`: the touch strip layout.

If something goes wrong, the plugin writes errors to `tcphandoff.log` in its install folder (`%APPDATA%\Elgato\StreamDeck\Plugins\com.local.tcphandoff.sdPlugin`).
