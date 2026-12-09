// typer.exe - types a string into the focused window using SendInput
// (the same Windows API BarRaider SuperMacro uses). No hooks, no drivers,
// no background process: it runs, types, and exits.
//
// Usage: typer.exe "<text>" [delayMs]
// Tokens: {ENTER} {SPACE} {TAB} {ESC} {BACKSPACE} {F1}..{F12}
// Everything else is typed literally ("*" becomes Shift+8, etc.).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

static class Typer
{
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
    [StructLayout(LayoutKind.Explicit)]
    struct InputUnion { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public InputUnion u; }

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, INPUT[] inputs, int size);
    [DllImport("user32.dll")] static extern short VkKeyScanW(char ch);
    [DllImport("user32.dll")] static extern uint MapVirtualKeyW(uint code, uint mapType);

    const uint KEYEVENTF_KEYUP = 0x0002;
    const ushort VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12;

    static int delay = 10;

    static void Key(ushort vk, bool up)
    {
        var inp = new INPUT { type = 1 };
        inp.u.ki.wVk = vk;
        inp.u.ki.wScan = (ushort)MapVirtualKeyW(vk, 0);
        inp.u.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
        SendInput(1, new[] { inp }, Marshal.SizeOf(typeof(INPUT)));
    }

    static void Tap(ushort vk, bool shift, bool ctrl, bool alt)
    {
        if (shift) Key(VK_SHIFT, false);
        if (ctrl) Key(VK_CONTROL, false);
        if (alt) Key(VK_MENU, false);
        Key(vk, false);
        Key(vk, true);
        if (alt) Key(VK_MENU, true);
        if (ctrl) Key(VK_CONTROL, true);
        if (shift) Key(VK_SHIFT, true);
        if (delay > 0) Thread.Sleep(delay);
    }

    static readonly Dictionary<string, ushort> Named = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase)
    {
        { "ENTER", 0x0D }, { "SPACE", 0x20 }, { "TAB", 0x09 }, { "ESC", 0x1B }, { "BACKSPACE", 0x08 },
        { "F1", 0x70 }, { "F2", 0x71 }, { "F3", 0x72 }, { "F4", 0x73 }, { "F5", 0x74 }, { "F6", 0x75 },
        { "F7", 0x76 }, { "F8", 0x77 }, { "F9", 0x78 }, { "F10", 0x79 }, { "F11", 0x7A }, { "F12", 0x7B },
    };

    static int Main(string[] args)
    {
        if (args.Length < 1) return 1;
        string text = args[0];
        if (args.Length > 1) int.TryParse(args[1], out delay);

        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (c == '{')
            {
                int end = text.IndexOf('}', i);
                if (end > i)
                {
                    string name = text.Substring(i + 1, end - i - 1);
                    ushort vk;
                    if (Named.TryGetValue(name, out vk)) { Tap(vk, false, false, false); i = end; continue; }
                }
            }
            short scan = VkKeyScanW(c);
            if (scan == -1) continue; // character not on this keyboard layout
            ushort key = (ushort)(scan & 0xFF);
            int mods = (scan >> 8) & 0xFF;
            // Letters go out unshifted, exactly like SuperMacro's {{G}} (CRC upper-cases input anyway).
            if (c >= 'A' && c <= 'Z') mods &= ~1;
            Tap(key, (mods & 1) != 0, (mods & 2) != 0, (mods & 4) != 0);
        }
        return 0;
    }
}
