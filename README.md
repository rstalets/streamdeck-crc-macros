# CRC Macros for Stream Deck

Stream Deck buttons for VATSIM controllers using **CRC**.

Press a button and CRC's STARS window comes to the front and the command is typed for you. It works for handoffs, point outs, `*T`, RUN DOWN, a number pad, or anything else you'd type into STARS. A **TCP Selector** dial lists the positions online around you, so a handoff is two moves: turn the dial, then press it. No dials? An **HO/PO Button** keeps its own TCP: hold it to step to the next one, press it to type.

> **Pre-release.** CRC Macros is in testing. It will be available from the Elgato Marketplace in the future. Until then, install it from the GitHub Releases page as described below.

## What you need

- Windows 10 or 11
- The Elgato Stream Deck app, version 6.5 or newer
- A Stream Deck. The TCP Selector dial needs a model with dials (Stream Deck + or Stream Deck + XL); all other buttons work on any Stream Deck.
- CRC, connected to VATSIM

## Install

1. Go to the [latest release](../../releases/latest).
2. Under **Assets**, download **CRC-Macros.streamDeckPlugin**.
3. Double-click the downloaded file.
4. When the Stream Deck app asks whether to install the plugin, click **Install**.

**To update:** download the newer release and double-click it the same way. Your buttons and settings are kept.

**To uninstall:** in the Stream Deck app, open **Preferences** → **Plugins**, select **CRC Macros**, and click the uninstall button.

## Add buttons to your Stream Deck

In the Stream Deck app's list of actions, find the **CRC Macros** category and drag actions onto your keys:

- Buttons are under the **Keys** tab.
- The **TCP Selector** is under the **Dials** tab.

Click a button in the Stream Deck app to change its settings.

## The buttons

| Action | What it does |
|---|---|
| **TCP Selector** (dial) | Turn to choose who to hand off to. Press the dial to type the handoff, for example `6G`. Hold it to type a point out instead, for example `6G*`. Tap the screen above the dial to jump back to the first one in the list. Each dial keeps its own pick, so you can keep several handoff TCPs ready at once. |
| **HO/PO Button** | Types a handoff (`6G`) or a point out (`6G*`), whichever you set. It either keeps its own TCP (hold the button to step to the next one), or types whatever a dial has selected. The button shows the TCP it will type. |
| **Type in STARS** | Types whatever you set on the button, for example `*T`, `{SPACE}V`, `7`, `{ENTER}`, or `{SHIFT+F3}` for RUN DOWN. You can give it a label of up to two lines. |
| **Type in Current Window** | Same as Type in STARS, but types into whichever window you're already in instead of switching to STARS first. |

Every button except **Type in Current Window** brings CRC's STARS window to the front before typing. If no STARS window is open, nothing is typed. You'll see a warning on the button and on the dial's screen instead, so a stray press never types into another app.

### What you can type

Letters, numbers and symbols are typed as you enter them. Special keys go in curly braces:

| Write | To press |
|---|---|
| `{ENTER}` `{ESC}` `{TAB}` `{SPACE}` `{BACKSPACE}` | Enter, Esc, Tab, Space, Backspace |
| `{F1}` to `{F12}` | Function keys |
| `{UP}` `{DOWN}` `{LEFT}` `{RIGHT}` `{HOME}` `{END}` `{PGUP}` `{PGDN}` `{INSERT}` `{DELETE}` | Arrow and navigation keys |
| `{SHIFT+F3}` `{CTRL+A}` `{ALT+X}` | A key with Shift, Ctrl and/or Alt held |

For example, RUN DOWN is `{SHIFT+F3}`. A space followed by V is `{SPACE}V`. `*T` types an asterisk then T.

You can mix keys and text on one button. `{CTRL+F2}722{ENTER}` presses Ctrl+F2, types 722, then presses Enter, for example to show or hide a map. The modifier is let go before the text is typed.

**Coming from BarRaider SuperMacro?** `{{SHIFT}{F3}}` becomes `{SHIFT+F3}`, `{{SPACE}}{{V}}` becomes `{SPACE}V`, `{{Enter}}` becomes `{ENTER}`, and `{{SHIFT}{8}}{{T}}` becomes `*T`.

## The TCP Selector dial

When you're connected in CRC, the dial fills itself with the positions you're likely to hand off to. It updates as controllers log on and off.

| You're working | The dial shows |
|---|---|
| A tower | The TRACON positions that cover your airport, then Center |
| A TRACON | The other TRACON positions online, then the towers in your area, then Center |
| Center | Your own list (see Settings) |

- **Who appears:** only positions someone is actually working. If 5W is being covered by 6G, you'll see 6G. Once someone opens 5W, it's added.
- **Who doesn't:** observers and your own position.
- **Staying on your pick:** the position you've selected stays selected as the list changes. When someone logs on or off, the dial's screen briefly shows `+5W ONLINE` or `6G OFFLINE`.
- **When your pick closes:** the dial or button doesn't switch to someone else. It keeps showing the closed TCP, says **CLOSED**, and blinks red. Pressing it types nothing until you pick another TCP (turn the dial, tap its screen, or hold the button). If the position reopens first, it goes back to normal on its own. Buttons that follow that dial blink too. If nobody at all is left online, a turn, tap or hold clears it to `—` and stops the blinking; the next position to open then shows up as usual, with `+6G ONLINE`.
- **New position:** when you move to another position, or switch between Auto and Manual, each dial and button starts again at the first TCP in the new list.

It also works when you connect as an observer, which is handy for trying things out.

The top line of the dial's screen tells you what it's doing:

| Shows | Meaning |
|---|---|
| `AUTO · SAN_TWR` | You're connected as SAN_TWR and the list is live |
| `OBS · SAN_TWR` | You're observing SAN_TWR and the list is live |
| `TEST · SAN_W_APP` | Test mode is on (see Settings) |
| `FEED OFFLINE · …` | Online controller data can't be reached right now; showing the last list |
| `MANUAL · …` | Showing your own list, for example because CRC is closed or you're on a Center position |

The dial learns your position from CRC's own files on your PC, and learns who's online from VATSIM's public vNAS controller data. Nothing needs to be set up, and it works for any ARTCC.

## Settings

Click a TCP Selector or an HO/PO Button in the Stream Deck app to see these. The panel also shows what the dial currently sees.

The top of the panel is for that one dial or button:

- **Dial: knob number.** Dials are numbered by position, 1 to 4 from the left on a Stream Deck +. HO/PO Buttons use this number to follow a dial. Change it if you have dials on more than one deck, so each has its own number (1 to 8).
- **HO/PO Button: type.** HO types the TCP; PO types it followed by `*`.
- **HO/PO Button: TCP from.**
  - **This button** (default): the button keeps its own TCP and shows it. Press to type it; hold to step to the next one. Works on any Stream Deck.
  - **Knob 1** to **Knob 8**: types whatever that dial has selected. Pressing the button doesn't change the dial.

The rest is shared by every dial and button:

- **Mode:**
  - **Auto** (default): fill the dial from CRC, as described above.
  - **Manual:** always use your own list.
- **Towers and Center:**
  - Whether to include tower positions when you're on a TRACON position, and whether that means the towers in your area or every tower in the TRACON.
  - Whether to include Center sectors.
  - The Center prefix: `C` by default, so sector 25 is typed as `C25`.
- **Pinned TCPs:** always shown on the dial in Auto mode.
- **Test as position:** type a callsign such as `SAN_TWR` to see what the dial would show for that position without connecting. Who's online still comes from the live network. Clear it when you're done.
- **Manual list:** your own list of TCPs, one per line. `6G` shows and types 6G. `Getty=6G` shows "Getty" and types 6G. This list is used in Manual mode and whenever the automatic list isn't available.
- **Typing:**
  - **CRC window to switch to:** normally `STARS`, which matches a window titled like `CRC : 1 : STARS : SBA-1S`. Leave it empty to type into whatever window is in front.
  - **Go back to the first TCP after each handoff.**
  - **Delay between keystrokes:** 10 ms by default.
  - **Long press:** how long to hold before a press counts as long, 200 ms by default. Holding a dial types a point out; holding an HO/PO Button that keeps its own TCP steps to the next one.

For **Type in STARS** and **Type in Current Window** buttons, click the button to set what it types and its label.

## Troubleshooting

**A button flashes a warning and nothing is typed.** No CRC STARS window was found or it couldn't be brought to the front. Open a STARS display in CRC and try again. If your STARS window has a different title, change **CRC window to switch to** in the settings.

**The dial shows `MANUAL · CRC closed` or `MANUAL · not connected`.** Start CRC and connect to a position, as a controller or an observer. The dial switches to the live list within a few seconds.

**The dial's screen only shows "TCP Selector (dial)" and a small icon.** Restart the Stream Deck app: right-click its icon in the system tray, choose Quit, then start it again.

**The Stream Deck app says the plugin is already installed.** The version you double-clicked isn't newer than the one you have. Download the latest release.

**Your antivirus warns about the plugin.** CRC Macros includes a small helper program that types the keys for you. It runs only when you press a button, then closes. You can check its source code in this repository (`src/typer.cs`).

To report a problem, open an issue on this repository. If you can, include the file `crcmacros.log` from `%APPDATA%\Elgato\StreamDeck\Plugins\com.ryanstalets.crcmacros.sdPlugin`.

## For developers

### Build and test locally

You need Windows. The build uses the C# compiler that comes with Windows.

```powershell
.\build.ps1      # builds typer.exe and CRC-Macros.streamDeckPlugin
& "$env:APPDATA\Elgato\StreamDeck\NodeJS\24.22.1\node.exe" --test (Get-ChildItem test\*.test.js).FullName
```

Double-click the built `CRC-Macros.streamDeckPlugin` to install your local build.

### Releases

GitHub Actions builds and tests every push on a Windows runner. To publish a release, tag and push:

```powershell
git tag v0.2.0; git push origin v0.2.0
```

Don't edit the version by hand. `manifest.json` keeps `0.0.0.0`, and the build writes `<latest tag>.<UTC date-time stamp>` into the package (e.g. `0.2.0.263441201`), so each build installs over the last. Versions stay `0.x` until the first Marketplace release, `1.0.0`.

### How it works

| File | Role |
|---|---|
| `com.ryanstalets.crcmacros.sdPlugin/bin/plugin.js` | Talks to the Stream Deck app and draws the buttons and dial screen |
| `bin/engine.js` | Decides what's on the dials, what each one has selected, and what the status line says |
| `bin/controls.js` | Which selection each dial and button uses, and short vs long presses |
| `bin/crc.js` | Reads CRC's log, profile and ARTCC files to find your position |
| `bin/roster.js` | Turns ARTCC data and the vNAS feed into the list of TCPs |
| `bin/render.js` | Draws the button images and the dial screen |
| `src/typer.cs` | Source for `typer.exe`, which switches to the STARS window and types. It exits with code `2` if there's no matching window and `3` if the window couldn't be brought to the front; in both cases it types nothing. `--dry` prints keys instead of typing (used by the tests). |
