"""MuGo as a real desktop app.

A native window (WebView2 on Windows, via pywebview) instead of a browser tab,
plus a small always-on-top mini player that appears when MuGo is minimised or
in the background. The music keeps playing in the main window (hidden when
"closed" to the tray); the mini player only displays state and sends commands
to it through pywebview's JS bridge.
"""
from __future__ import annotations

import json
import threading
from pathlib import Path

MINI_W, MINI_H = 384, 96


class Bridge:
    """Methods callable from JavaScript as `pywebview.api.<name>()` (main and mini window).
    Attributes starting with "_" are not exposed to JS."""

    def __init__(self, app: "NativeApp"):
        self._app = app

    # main window → app
    def background(self, away: bool, has_song: bool, enabled: bool = True):
        """The main window lost (away=True) or regained focus."""
        a = self._app
        if not away:
            a._snoozed = False
            a.hide_mini()
        elif has_song and enabled and not a._snoozed:
            a.show_mini()

    def mini_show(self):
        self._app._snoozed = False
        self._app.show_mini()

    # mini window → app
    def mini_close(self):
        self._app._snoozed = True        # stay hidden until MuGo is focused again
        self._app.hide_mini()

    def open_main(self):
        self._app.show_main()

    def np_state(self):
        return self._app.eval_main("window.MuGoRemote ? MuGoRemote.state() : null")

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
        self._mini_shown = False
        self._lock = threading.Lock()
        geo = self._load_geo()
        api = Bridge(self)
        self.main = webview.create_window(
            "MuGo", url, width=geo.get("w", 1300), height=geo.get("h", 840), x=geo.get("x"), y=geo.get("y"),
            min_size=(860, 580), js_api=api, background_color="#07060C", text_select=False,
        )
        self.mini = webview.create_window(
            "MuGo mini player", url + "/static/mini.html", width=MINI_W, height=MINI_H, frameless=True,
            easy_drag=True, on_top=True, hidden=True, resizable=False, js_api=api, background_color="#141120",
        )
        self.main.events.closing += self._on_closing
        self.main.events.loaded += lambda: print("[MuGo] native window loaded")
        self.mini.events.loaded += lambda: print("[MuGo] mini player loaded")

    # ---------------- windows ----------------
    def run(self, func=None) -> None:
        """Blocks until the app quits."""
        self._webview.settings["ALLOW_DOWNLOADS"] = True          # playlist ZIPs, "save file"
        self._webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
        storage = self._data_dir / "webview"
        storage.mkdir(parents=True, exist_ok=True)
        # private_mode=False + storage_path keeps localStorage (settings) between runs
        self._webview.start(func, private_mode=False, storage_path=str(storage))

    def show_main(self) -> None:
        self.hide_mini()
        try:
            self.main.show()
            self.main.restore()
        except Exception as e:
            print(f"[MuGo] could not show window: {e}")

    def show_mini(self) -> None:
        with self._lock:
            if self._mini_shown or self._quitting:
                return
            try:
                s = self._webview.screens[0]
                self.mini.move(max(0, s.width - MINI_W - 24), max(0, s.height - MINI_H - 72))
            except Exception:
                pass
            self.mini.show()
            self._mini_shown = True

    def hide_mini(self) -> None:
        with self._lock:
            if not self._mini_shown:
                return
            self.mini.hide()
            self._mini_shown = False

    def eval_main(self, js: str):
        try:
            return self.main.evaluate_js(js)
        except Exception:
            return None

    def quit(self) -> None:
        self._quitting = True
        self._save_geo()
        for w in (self.mini, self.main):
            try:
                w.destroy()
            except Exception:
                pass

    # closing the window keeps MuGo (and the music) running in the tray
    def _on_closing(self):
        if self._quitting:
            return True
        self._save_geo()
        self.main.hide()
        has_song = self.eval_main("!!(window.MuGoRemote && MuGoRemote.state())")
        enabled = self.eval_main("window.MuGoRemote ? MuGoRemote.miniEnabled() : true")
        if has_song and enabled is not False:
            self._snoozed = False
            self.show_mini()
        return False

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
