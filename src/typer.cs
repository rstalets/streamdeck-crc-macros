// typer.exe - types a string into the focused window using SendInput
// (the same Windows API BarRaider SuperMacro uses). No hooks, no drivers,
// no background process: it runs, types, and exits.
//
// Usage: typer.exe "<text>" [delayMs] [focusTitle]
// Tokens: {ENTER} {SPACE} {TAB} {ESC} {BACKSPACE} {F1}..{F12}
// Everything else is typed literally ("*" becomes Shift+8, etc.).
//
// focusTitle: if given, first bring the visible CRC.exe window whose title contains it
// (e.g. "STARS" matches "CRC : 1 : STARS : SBA-1S") to the front. If there are several,
// the most recently used one wins. If none is found or it can't be focused, nothing is
// typed, so keystrokes never land in some other app (like a game).
// Exit codes: 0 typed, 1 bad args, 2 no matching CRC window, 3 couldn't focus it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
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

    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr hWnd, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool attach);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();

    /** Topmost (most recently used) visible CRC.exe window whose title contains `part`. */
    static IntPtr FindCrcWindow(string part)
    {
        IntPtr found = IntPtr.Zero;
        var names = new Dictionary<uint, string>();
        EnumWindows((h, l) =>
        {
            if (!IsWindowVisible(h)) return true;
            var sb = new StringBuilder(512);
            GetWindowTextW(h, sb, sb.Capacity);
            if (sb.ToString().IndexOf(part, StringComparison.OrdinalIgnoreCase) < 0) return true;
            uint pid;
            GetWindowThreadProcessId(h, out pid);
            string name;
            if (!names.TryGetValue(pid, out name))
            {
                try { name = Process.GetProcessById((int)pid).ProcessName; } catch { name = ""; }
                names[pid] = name;
            }
            if (!name.Equals("CRC", StringComparison.OrdinalIgnoreCase)) return true;
            found = h;
            return false; // EnumWindows goes top to bottom: first match is the most recent
        }, IntPtr.Zero);
        return found;
    }

    static bool WaitForeground(IntPtr h, int ms)
    {
        for (int t = 0; t < ms; t += 10)
        {
            if (GetForegroundWindow() == h) return true;
            Thread.Sleep(10);
        }
        return GetForegroundWindow() == h;
    }

    /** Bring a window to the front. Windows restricts this for background processes, hence the fallbacks. */
    static bool Focus(IntPtr h)
    {
        if (GetForegroundWindow() == h) return true;
        if (IsIconic(h)) ShowWindow(h, 9 /* SW_RESTORE */);

        // 1. Borrow the current foreground window's input state, then switch.
        uint pid;
        uint fgThread = GetWindowThreadProcessId(GetForegroundWindow(), out pid);
        uint me = GetCurrentThreadId();
        bool attached = fgThread != 0 && fgThread != me && AttachThreadInput(me, fgThread, true);
        BringWindowToTop(h);
        SetForegroundWindow(h);
        if (attached) AttachThreadInput(me, fgThread, false);
        if (WaitForeground(h, 150)) return true;

        // 2. Fallback: a synthetic Alt press lets this process change the foreground window.
        Key(VK_MENU, false);
        SetForegroundWindow(h);
        Key(VK_MENU, true);
        return WaitForeground(h, 250);
    }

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
        string focusTitle = args.Length > 2 ? args[2].Trim() : "";

        if (focusTitle.Length > 0)
        {
            IntPtr target = FindCrcWindow(focusTitle);
            if (target == IntPtr.Zero) return 2;
            bool wasForeground = GetForegroundWindow() == target;
            if (!Focus(target)) return 3;
            if (!wasForeground) Thread.Sleep(40); // let CRC settle keyboard focus before typing
        }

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
