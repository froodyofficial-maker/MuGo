"""MuGo as a real desktop app.

A native window (WebView2 on Windows, via pywebview) instead of a browser tab,
plus a small always-on-top mini player that appears when MuGo is minimised,
closed to the tray or behind another app. The music keeps playing in the main
window; the mini player only shows state and sends commands through
pywebview's JS bridge.

On Windows the "is MuGo in front?" check and the mini player's placement use
the Win32 API directly (polling the foreground window): the web page inside
WebView2 does not reliably get blur events when you switch apps, and the
mini player must appear WITHOUT stealing focus from the app you switched to.
"""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path

MINI_W, MINI_H = 384, 96
# Chromium/WebView2 throttles windows that are hidden, minimised or covered (and Windows 11 puts them
# in "efficiency mode"). For a music player that means glitches or stops when you alt-tab, so turn it off.
BACKGROUND_FLAGS = ("--disable-background-timer-throttling --disable-renderer-backgrounding "
                    "--disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required "
                    "--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,UseEcoQoSForBackgroundProcess")
MAIN_TITLE, MINI_TITLE = "MuGo", "MuGo mini player"


class Win32:
    """The few Win32 calls we need (ctypes, Windows only)."""

    def __init__(self):
        import ctypes
        from ctypes import wintypes
        self.c, self.w = ctypes, wintypes
        self.u = ctypes.windll.user32
        self.u.GetForegroundWindow.restype = wintypes.HWND
        self.u.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint]
        self.u.MonitorFromWindow.restype = wintypes.HANDLE
        self.pid = os.getpid()

    def find(self, title: str):
        """Top-level window of THIS process with this title (or "<anything> · <title>")."""
        found = []
        proto = self.c.WINFUNCTYPE(self.w.BOOL, self.w.HWND, self.w.LPARAM)

        def cb(hwnd, _):
            pid = self.w.DWORD()
            self.u.GetWindowThreadProcessId(hwnd, self.c.byref(pid))
            if pid.value == self.pid:
                buf = self.c.create_unicode_buffer(256)
                self.u.GetWindowTextW(hwnd, buf, 256)
                t = buf.value
                if t == title or (t.endswith(" · " + title) and title == MAIN_TITLE):
                    found.append(hwnd)
            return True
        self.u.EnumWindows(proto(cb), 0)
        return found[0] if found else None

    def round_corners(self, hwnd) -> None:
        """Windows 11 rounds the corners of the frameless mini player (older Windows ignores this)."""
        try:
            value = self.c.c_int(2)             # DWMWCP_ROUND for DWMWA_WINDOW_CORNER_PREFERENCE (33)
            self.c.windll.dwmapi.DwmSetWindowAttribute(self.w.HWND(hwnd), 33, self.c.byref(value), 4)
        except Exception:
            pass

    def foreground(self):
        return self.u.GetForegroundWindow()

    def pid_of(self, hwnd) -> int:
        pid = self.w.DWORD()
        self.u.GetWindowThreadProcessId(hwnd, self.c.byref(pid))
        return pid.value

    def minimized(self, hwnd) -> bool:
        return bool(self.u.IsIconic(hwnd))

    def visible(self, hwnd) -> bool:
        return bool(self.u.IsWindowVisible(hwnd))

    def work_area(self, near_hwnd):
        """Usable area (above the taskbar) of the monitor MuGo is on, in real pixels."""
        class MONITORINFO(self.c.Structure):
            _fields_ = [("cbSize", self.w.DWORD), ("rcMonitor", self.w.RECT), ("rcWork", self.w.RECT), ("dwFlags", self.w.DWORD)]
        mon = self.u.MonitorFromWindow(near_hwnd, 1)  # MONITOR_DEFAULTTOPRIMARY
        mi = MONITORINFO(); mi.cbSize = self.c.sizeof(MONITORINFO)
        self.u.GetMonitorInfoW(mon, self.c.byref(mi))
        return mi.rcWork

    def size(self, hwnd):
        r = self.w.RECT()
        self.u.GetWindowRect(hwnd, self.c.byref(r))
        return r.right - r.left, r.bottom - r.top

    def show_corner(self, hwnd, near_hwnd) -> None:
        """Show top-most in the bottom-right corner WITHOUT taking focus."""
        area = self.work_area(near_hwnd)
        w, h = self.size(hwnd)
        dpi = self.u.GetDpiForWindow(hwnd) if hasattr(self.u, "GetDpiForWindow") else 96
        m = int(16 * (dpi or 96) / 96)
        x, y = area.right - w - m, area.bottom - h - m
        # HWND_TOPMOST, SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW
        self.u.SetWindowPos(hwnd, -1, x, y, 0, 0, 0x0001 | 0x0010 | 0x0040)
        self.u.ShowWindow(hwnd, 4)  # SW_SHOWNOACTIVATE

    def hide(self, hwnd) -> None:
        self.u.ShowWindow(hwnd, 0)  # SW_HIDE

    def focus(self, hwnd) -> None:
        if self.minimized(hwnd):
            self.u.ShowWindow(hwnd, 9)  # SW_RESTORE
        self.u.SetForegroundWindow(hwnd)


class Bridge:
    """Methods callable from JavaScript as `pywebview.api.<name>()` (main and mini window).
    Attributes starting with "_" are not exposed to JS."""

    def __init__(self, app: "NativeApp"):
        self._app = app

    def status(self, has_song: bool, enabled: bool = True, tray: bool = False):
        """The main window reports whether a song is loaded, if the mini player is wanted and
        whether closing the window should keep MuGo playing in the tray."""
        self._app._has_song = bool(has_song) or self._app._selftest
        self._app._enabled = bool(enabled)
        self._app._tray_on_close = bool(tray)
        if not enabled:
            self._app.hide_mini()

    def background(self, away: bool, has_song: bool, enabled: bool = True):   # older pages
        self.status(has_song, enabled)

    def mini_show(self):
        """The mini player button: show it now (even while MuGo is in front)."""
        self._app._snoozed = False
        self._app._forced = True
        self._app.show_mini()

    def mini_close(self):
        self._app._snoozed = True        # stay hidden until MuGo is in front again
        self._app._forced = False
        self._app.hide_mini()

    def open_main(self):
        self._app.show_main()

    def np_state(self):
        a = self._app
        if not a._mini_shown:          # hidden: don't poke the main window (keeps its audio smooth)
            return a._last_state
        a._last_state = a.eval_main("window.MuGoRemote ? MuGoRemote.state() : null")
        return a._last_state

    def np_cmd(self, cmd: str):
        self._app.eval_main(f"window.MuGoRemote && MuGoRemote.cmd({json.dumps(str(cmd))})")
        return self.np_state()

    def is_native(self):
        return True


class NativeApp:
    def __init__(self, url: str, data_dir: Path):
        import webview  # pywebview; raises ImportError when not installed

        self._webview = webview
        self._data_dir = data_dir
        self._geo_path = data_dir / "window.json"
        self._quitting = False
        self._snoozed = False
        self._forced = False        # shown with the button while MuGo is in front
        self._selftest = bool(os.environ.get("MUGO_SELFTEST"))   # CI: behave as if a song is loaded
        self._has_song = self._selftest
        self._enabled = True
        self._mini_shown = False
        self._mini_ever_shown = False
        self._last_state = None
        self._tray_on_close = False      # default: closing the window quits MuGo
        self._lock = threading.Lock()
        self._w32 = Win32() if os.name == "nt" else None
        self._hmain = self._hmini = None
        geo = self._load_geo()
        api = Bridge(self)
        self.main = webview.create_window(
            MAIN_TITLE, url, width=geo.get("w", 1300), height=geo.get("h", 840), x=geo.get("x"), y=geo.get("y"),
            min_size=(860, 580), js_api=api, background_color="#090707", text_select=False,
        )
        self.mini = webview.create_window(
            MINI_TITLE, url + "/static/mini.html", width=MINI_W, height=MINI_H, frameless=True,
            easy_drag=True, on_top=True, hidden=True, resizable=False, js_api=api, background_color="#120D0C",
        )
        self.main.events.closing += self._on_closing
        self.main.events.loaded += lambda: print("[MuGo] native window loaded")
        self.mini.events.loaded += lambda: print("[MuGo] mini player loaded")

    # ---------------- lifecycle ----------------
    def run(self) -> None:
        """Blocks until the app quits."""
        self._webview.settings["ALLOW_DOWNLOADS"] = True          # playlist ZIPs, "save file"
        self._webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
        storage = self._data_dir / "webview"
        storage.mkdir(parents=True, exist_ok=True)
        os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = BACKGROUND_FLAGS
        # private_mode=False + storage_path keeps localStorage (settings) between runs
        self._webview.start(self._watch, private_mode=False, storage_path=str(storage))

    def quit(self) -> None:
        self._quitting = True
        self._save_geo()
        for w in (self.mini, self.main):
            try:
                w.destroy()
            except Exception:
                pass

    # ---------------- watching what's in front ----------------
    def _watch(self) -> None:
        """Runs in the background once the windows exist: show the mini player when you're away."""
        w = self._w32
        while not self._quitting:
            time.sleep(0.3)
            try:
                if w is None:
                    continue                         # non-Windows: the button still works
                if not self._hmain:
                    self._hmain = w.find(MAIN_TITLE)
                if not self._hmini:
                    self._hmini = w.find(MINI_TITLE)
                    if self._hmini:
                        w.round_corners(self._hmini)
                if not (self._hmain and self._hmini):
                    continue
                fg = w.foreground()
                main_in_front = fg == self._hmain and w.visible(self._hmain) and not w.minimized(self._hmain)
                ours = fg and w.pid_of(fg) == w.pid       # e.g. a file dialog MuGo opened
                if main_in_front or (ours and fg != self._hmini):
                    self._snoozed = False
                    if not self._forced:
                        self.hide_mini()
                    continue
                if fg == self._hmini:
                    continue
                self._forced = False
                if self._has_song and self._enabled and not self._snoozed:
                    self.show_mini()
            except Exception as e:
                print(f"[MuGo] mini player watcher: {e}")
                time.sleep(2)

    # ---------------- windows ----------------
    def show_main(self) -> None:
        self._forced = False
        self.hide_mini()
        try:
            self.main.show()
            self.main.restore()
            if self._w32 and self._hmain:
                self._w32.focus(self._hmain)
        except Exception as e:
            print(f"[MuGo] could not show window: {e}")

    def show_mini(self) -> None:
        with self._lock:
            if self._mini_shown or self._quitting:
                return
            w = self._w32
            if w and self._hmini:
                if not self._mini_ever_shown:
                    # the very first time, let pywebview show it (so WebView2 knows it is visible),
                    # then hand focus straight back to whatever was in front
                    before = w.foreground()
                    self.mini.show()
                    if before and before != self._hmini:
                        w.u.SetForegroundWindow(before)
                    self._mini_ever_shown = True
                w.show_corner(self._hmini, self._hmain or self._hmini)
            else:
                self.mini.show()
            self._mini_shown = True

    def hide_mini(self) -> None:
        with self._lock:
            if not self._mini_shown:
                return
            if self._w32 and self._hmini:
                self._w32.hide(self._hmini)
            else:
                self.mini.hide()
            self._mini_shown = False

    def eval_main(self, js: str):
        try:
            return self.main.evaluate_js(js)
        except Exception:
            return None

    # closing the window keeps MuGo (and the music) running in the tray; the watcher shows the mini player
    def _on_closing(self):
        if self._quitting:
            return True
        self._save_geo()
        if self._tray_on_close:           # Settings → "Keep playing after closing"
            self.main.hide()
            return False
        # quit for real: close the hidden mini window too, or MuGo would keep running invisibly
        self._quitting = True
        threading.Thread(target=self._close_mini, daemon=True).start()
        return True

    def _close_mini(self):
        try:
            self.mini.destroy()
        except Exception:
            pass

    # ---------------- remember size / position ----------------
    def _load_geo(self) -> dict:
        try:
            g = json.loads(self._geo_path.read_text("utf-8"))
            return {k: int(v) for k, v in g.items() if k in ("w", "h", "x", "y") and v is not None}
        except Exception:
            return {}

    def _save_geo(self) -> None:
        try:
            m = self.main
            if m.width and m.height and m.width > 400:
                self._geo_path.write_text(json.dumps({"w": m.width, "h": m.height, "x": m.x, "y": m.y}), "utf-8")
        except Exception:
            pass
