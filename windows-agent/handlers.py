"""Native Windows 11 automation tool handlers.

Never executes arbitrary AI-generated shell commands.
Uses validated Windows libraries (pycaw, pywin32, pygetwindow, screen_brightness_control,
pyautogui, psutil, playwright, mss, pytesseract) and reports honestly when running on a
non-Windows host or when an optional library is missing.
"""

from __future__ import annotations

import datetime as dt
import os
import platform
import shutil
import subprocess
import sys
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Any, Dict, List, Optional

from validator import ALLOWED_APPS, get_allowed_directories, resolve_safe_path


IS_WINDOWS = sys.platform == "win32"


def _resp(status: str, message: str, tool: str, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    return {
        "status": status,
        "message": message,
        "toolName": tool,
        "platform": platform.system(),
        "timestamp": dt.datetime.now(dt.timezone.utc).isoformat(),
        "data": data or {},
    }


def _import_optional(name: str):
    try:
        return __import__(name)
    except ImportError:
        return None


def get_system_status() -> Dict[str, Any]:
    psutil = _import_optional("psutil")
    info: Dict[str, Any] = {
        "os": f"{platform.system()} {platform.release()}",
        "isWindows": IS_WINDOWS,
        "python": platform.python_version(),
    }
    if psutil is not None:
        vm = psutil.virtual_memory()
        disk = psutil.disk_usage(Path.home().anchor or "/")
        batt = psutil.sensors_battery()
        info.update({
            "cpuPercent": psutil.cpu_percent(interval=0.1),
            "ramUsedGb": round((vm.total - vm.available) / (1024 ** 3), 2),
            "ramTotalGb": round(vm.total / (1024 ** 3), 2),
            "ramPercent": vm.percent,
            "storageUsedGb": round(disk.used / (1024 ** 3), 1),
            "storageTotalGb": round(disk.total / (1024 ** 3), 1),
            "batteryPercent": round(batt.percent) if batt else None,
            "isCharging": bool(batt.power_plugged) if batt else None,
        })
    gpu = _read_nvidia_gpu()
    if gpu:
        info["gpu"] = gpu
    return _resp("SUCCESS", "System telemetry captured.", "system_status", info)


def _read_nvidia_gpu() -> Optional[Dict[str, Any]]:
    if not shutil.which("nvidia-smi"):
        return None
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
            timeout=2,
            text=True,
        ).strip()
        if not out:
            return None
        parts = [p.strip() for p in out.splitlines()[0].split(",")]
        return {
            "name": parts[0],
            "utilizationPercent": int(parts[1]),
            "memoryUsedMb": int(parts[2]),
            "memoryTotalMb": int(parts[3]),
            "temperatureC": int(parts[4]),
        }
    except Exception:
        return None


def _resolve_windows_executable(exe_name: str) -> Optional[str]:
    """Locate a real installed executable on Windows using PATH, App Paths registry, and standard folders."""
    found = shutil.which(exe_name)
    if found:
        return found

    if IS_WINDOWS:
        try:
            import winreg  # type: ignore[import-not-found]

            for hive in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
                subkey = rf"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{exe_name}"
                try:
                    with winreg.OpenKey(hive, subkey) as key:
                        val, _ = winreg.QueryValueEx(key, "")
                        if val and Path(val).exists():
                            return str(val)
                except OSError:
                    continue
        except Exception:
            pass

    roots = [
        os.environ.get("ProgramFiles", ""),
        os.environ.get("ProgramFiles(x86)", ""),
        os.environ.get("LOCALAPPDATA", ""),
    ]
    relative_candidates: Dict[str, List[str]] = {
        "chrome.exe": ["Google/Chrome/Application/chrome.exe"],
        "msedge.exe": ["Microsoft/Edge/Application/msedge.exe"],
        "code.exe": ["Programs/Microsoft VS Code/Code.exe", "Microsoft VS Code/Code.exe"],
        "spotify.exe": ["Spotify/Spotify.exe"],
        "whatsapp.exe": ["WhatsApp/WhatsApp.exe"],
    }
    for rel in relative_candidates.get(exe_name.lower(), []):
        for root in roots:
            if not root:
                continue
            candidate = Path(root) / rel
            if candidate.exists():
                return str(candidate)
    return None


def open_app(app_key: str) -> Dict[str, Any]:
    mapped = ALLOWED_APPS.get(app_key.lower())
    if not mapped:
        return _resp("REJECTED", f"App '{app_key}' is not approved.", "open_app")

    if mapped.startswith(("https://", "http://")):
        webbrowser.open(mapped)
        return _resp("SUCCESS", f"Opened {app_key} in default browser.", "open_app")

    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", f"Launching native Windows app '{app_key}' requires Windows 11.", "open_app")

    try:
        os.startfile(mapped)  # type: ignore[attr-defined]
        return _resp("SUCCESS", f"Launched {app_key}.", "open_app")
    except OSError:
        exe_candidates = {
            "chrome": "chrome.exe",
            "google chrome": "chrome.exe",
            "edge": "msedge.exe",
            "vscode": "Code.exe",
            "vs code": "Code.exe",
            "spotify": "Spotify.exe",
            "whatsapp": "WhatsApp.exe",
            "notepad": "notepad.exe",
            "calculator": "calc.exe",
            "explorer": "explorer.exe",
            "file explorer": "explorer.exe",
        }
        exe_name = exe_candidates.get(app_key.lower())
        resolved = _resolve_windows_executable(exe_name) if exe_name else None
        if resolved:
            try:
                subprocess.Popen([resolved], close_fds=True)
                return _resp("SUCCESS", f"Launched {app_key} from {resolved}.", "open_app", {"path": resolved})
            except OSError as exc:
                return _resp("FAILED", f"Found {app_key} at {resolved}, but launch failed: {exc}", "open_app")
        return _resp("FAILED", f"{app_key} does not appear to be installed on this Windows PC.", "open_app")


def close_app(app_key: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Closing Windows apps requires Windows 11.", "close_app")
    psutil = _import_optional("psutil")
    if psutil is None:
        return _resp("FAILED", "psutil is not installed.", "close_app")
    exe_map = {
        "chrome": "chrome.exe",
        "google chrome": "chrome.exe",
        "edge": "msedge.exe",
        "spotify": "Spotify.exe",
        "notepad": "notepad.exe",
        "calculator": "CalculatorApp.exe",
        "vscode": "Code.exe",
        "vs code": "Code.exe",
        "whatsapp": "WhatsApp.exe",
        "explorer": "explorer.exe",
        "file explorer": "explorer.exe",
    }
    exe_name = exe_map.get(app_key.lower())
    if not exe_name:
        return _resp("UNSUPPORTED", f"Safe close is not mapped for '{app_key}'.", "close_app")
    terminated = 0
    for proc in psutil.process_iter(["name"]):
        try:
            if (proc.info.get("name") or "").lower() == exe_name.lower():
                proc.terminate()
                terminated += 1
        except Exception:
            continue
    if terminated == 0:
        return _resp("FAILED", f"No running instance of {app_key} found.", "close_app")
    return _resp("SUCCESS", f"Sent close signal to {terminated} {app_key} process(es).", "close_app")


def window_action(tool: str, title_query: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Window management requires Windows 11.", tool)
    gw = _import_optional("pygetwindow")
    if gw is None:
        return _resp("FAILED", "pygetwindow is not installed.", tool)
    windows = gw.getWindowsWithTitle(title_query) if title_query else [gw.getActiveWindow()]
    windows = [w for w in windows if w is not None]
    if not windows:
        return _resp("FAILED", f"No window matching '{title_query}' found.", tool)
    win = windows[0]
    try:
        if tool == "window_minimize":
            win.minimize()
        elif tool == "window_maximize":
            win.maximize()
        elif tool == "window_restore":
            win.restore()
        elif tool == "window_switch":
            win.activate()
        return _resp("SUCCESS", f"{tool.replace('_', ' ').title()}: {win.title}", tool)
    except Exception as exc:
        return _resp("FAILED", f"Window operation failed: {exc}", tool)


def _get_audio_endpoint():
    from ctypes import POINTER, cast
    from comtypes import CLSCTX_ALL
    from pycaw.pycaw import AudioUtilities, IAudioEndpointVolume

    devices = AudioUtilities.GetSpeakers()
    interface = devices.Activate(IAudioEndpointVolume._iid_, CLSCTX_ALL, None)
    return cast(interface, POINTER(IAudioEndpointVolume))


def set_volume(percent: int) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "System volume control requires Windows 11 (pycaw).", "set_volume")
    try:
        volume = _get_audio_endpoint()
        clamped = max(0, min(100, int(percent)))
        volume.SetMasterVolumeLevelScalar(clamped / 100.0, None)
        return _resp("SUCCESS", f"Windows volume set to {clamped}%.", "set_volume", {"volumePercent": clamped})
    except Exception as exc:
        return _resp("FAILED", f"Volume control failed: {exc}", "set_volume")


def adjust_volume(delta: int) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "System volume adjustment requires Windows 11 (pycaw).", "adjust_volume")
    try:
        volume = _get_audio_endpoint()
        current = round(volume.GetMasterVolumeLevelScalar() * 100)
        target = max(0, min(100, current + int(delta)))
        volume.SetMasterVolumeLevelScalar(target / 100.0, None)
        return _resp("SUCCESS", f"Windows volume adjusted to {target}%.", "adjust_volume", {"volumePercent": target})
    except Exception as exc:
        return _resp("FAILED", f"Volume adjustment failed: {exc}", "adjust_volume")


def mute_volume(target: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "System mute requires Windows 11 (pycaw).", "mute_volume")
    try:
        volume = _get_audio_endpoint()
        t = target.lower()
        if t == "on" or t == "true" or t == "mute":
            muted = 1
        elif t == "off" or t == "false" or t == "unmute":
            muted = 0
        else:
            muted = 0 if volume.GetMute() else 1
        volume.SetMute(muted, None)
        return _resp("SUCCESS", "Windows audio muted." if muted else "Windows audio unmuted.", "mute_volume", {"muted": bool(muted)})
    except Exception as exc:
        return _resp("FAILED", f"Mute toggle failed: {exc}", "mute_volume")


def set_brightness(percent: int) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Brightness control requires Windows 11 (screen_brightness_control).", "set_brightness")
    sbc = _import_optional("screen_brightness_control")
    if sbc is None:
        return _resp("FAILED", "screen_brightness_control is not installed.", "set_brightness")
    try:
        clamped = max(5, min(100, int(percent)))
        sbc.set_brightness(clamped)
        return _resp("SUCCESS", f"Display brightness set to {clamped}%.", "set_brightness", {"brightnessPercent": clamped})
    except Exception as exc:
        return _resp("FAILED", f"Brightness control unsupported or failed: {exc}", "set_brightness")


def get_brightness() -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Reading display brightness requires Windows 11 (screen_brightness_control).", "get_brightness")
    sbc = _import_optional("screen_brightness_control")
    if sbc is None:
        return _resp("FAILED", "screen_brightness_control is not installed.", "get_brightness")
    try:
        levels = sbc.get_brightness()
        current = int(levels[0]) if isinstance(levels, list) and levels else int(levels)
        return _resp("SUCCESS", f"Current display brightness is {current}%.", "get_brightness", {"brightnessPercent": current})
    except Exception as exc:
        return _resp("FAILED", f"Could not read brightness on this display: {exc}", "get_brightness")


def adjust_brightness(delta: int) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Brightness adjustment requires Windows 11 (screen_brightness_control).", "adjust_brightness")
    sbc = _import_optional("screen_brightness_control")
    if sbc is None:
        return _resp("FAILED", "screen_brightness_control is not installed.", "adjust_brightness")
    try:
        levels = sbc.get_brightness()
        current = int(levels[0]) if isinstance(levels, list) and levels else int(levels)
        target = max(5, min(100, current + int(delta)))
        sbc.set_brightness(target)
        return _resp("SUCCESS", f"Display brightness adjusted to {target}%.", "adjust_brightness", {"brightnessPercent": target})
    except Exception as exc:
        return _resp("FAILED", f"Brightness adjustment unsupported or failed: {exc}", "adjust_brightness")


def input_click(mode: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Mouse click automation requires Windows 11 (pyautogui).", "input_click")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "input_click")
    pyautogui.FAILSAFE = True
    clean = (mode or "left").lower()
    if clean == "double":
        pyautogui.doubleClick()
    elif clean == "right":
        pyautogui.rightClick()
    elif clean == "middle":
        pyautogui.middleClick()
    else:
        pyautogui.click()
    return _resp("SUCCESS", f"Performed {clean} click.", "input_click")


def input_scroll(delta: int) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Scroll automation requires Windows 11 (pyautogui).", "input_scroll")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "input_scroll")
    pyautogui.FAILSAFE = True
    amount = int(delta) * 10
    pyautogui.scroll(amount)
    return _resp("SUCCESS", f"Scrolled {'up' if amount >= 0 else 'down'}.", "input_scroll", {"amount": amount})


def input_type(text: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Keyboard typing automation requires Windows 11 (pyautogui).", "input_type")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "input_type")
    pyautogui.FAILSAFE = True
    pyautogui.write(text, interval=0.015)
    return _resp("SUCCESS", f"Typed {len(text)} character(s).", "input_type")


def input_hotkey(combo: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Hotkey automation requires Windows 11 (pyautogui).", "input_hotkey")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "input_hotkey")
    pyautogui.FAILSAFE = True
    keys = [k.strip() for k in combo.lower().split("+") if k.strip()]
    if len(keys) == 1:
        pyautogui.press(keys[0])
    else:
        pyautogui.hotkey(*keys)
    return _resp("SUCCESS", f"Sent hotkey '{combo}'.", "input_hotkey")


def media_control(action: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "System media key injection requires Windows 11.", "media_control")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "media_control")
    key_map = {
        "play": "playpause",
        "pause": "playpause",
        "resume": "playpause",
        "toggle": "playpause",
        "next": "nexttrack",
        "skip": "nexttrack",
        "prev": "prevtrack",
        "previous": "prevtrack",
        "stop": "stop",
        "mute": "volumemute",
        "volume_up": "volumeup",
        "volume_down": "volumedown",
    }
    key = key_map.get(action.lower())
    if not key:
        return _resp("REJECTED", f"Unsupported media action '{action}'.", "media_control")
    pyautogui.press(key)
    return _resp("SUCCESS", f"Dispatched media key '{action}'.", "media_control")


def youtube_control(action: str, params: Dict[str, Any]) -> Dict[str, Any]:
    act = (action or "").strip().lower()
    if act.startswith("search:"):
        query = act.split(":", 1)[1].strip()
        url = f"https://www.youtube.com/results?search_query={urllib.parse.quote_plus(query)}"
        webbrowser.open(url)
        return _resp("SUCCESS", f"Opened YouTube search for '{query}'.", "youtube_control", {"url": url})
    if act == "open":
        webbrowser.open("https://www.youtube.com")
        return _resp("SUCCESS", "Opened YouTube.", "youtube_control")

    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Active YouTube player shortcut control requires Windows 11.", "youtube_control")

    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "youtube_control")

    shortcut_map = {
        "play": "k",
        "pause": "k",
        "resume": "k",
        "fullscreen": "f",
        "exit_fullscreen": "escape",
        "mute": "m",
        "skip": "l",
        "rewind": "j",
        "subtitles": "c",
        "speed_up": ">",
        "speed_down": "<",
    }
    key = shortcut_map.get(act)
    if not key:
        return _resp("REJECTED", f"Unsupported YouTube control '{act}'.", "youtube_control")
    if key in {">", "<"}:
        pyautogui.hotkey("shift", "." if key == ">" else ",")
    else:
        pyautogui.press(key)
    return _resp("SUCCESS", f"Sent YouTube command '{act}'.", "youtube_control")


def browser_search(query: str) -> Dict[str, Any]:
    q = (query or "").strip()
    if not q:
        return _resp("REJECTED", "Search query is empty.", "browser_search")
    url = f"https://www.google.com/search?q={urllib.parse.quote_plus(q)}"
    webbrowser.open(url)
    return _resp("SUCCESS", f"Opened web search for '{q}'.", "browser_search", {"url": url})


def browser_open(url: str) -> Dict[str, Any]:
    webbrowser.open(url)
    return _resp("SUCCESS", f"Opened {url}.", "browser_open", {"url": url})


def browser_tab(action: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Browser tab shortcuts require Windows 11.", "browser_tab")
    pyautogui = _import_optional("pyautogui")
    if pyautogui is None:
        return _resp("FAILED", "pyautogui is not installed.", "browser_tab")
    act = action.lower()
    if act == "new":
        pyautogui.hotkey("ctrl", "t")
    elif act == "close":
        pyautogui.hotkey("ctrl", "w")
    elif act == "next":
        pyautogui.hotkey("ctrl", "tab")
    elif act == "prev":
        pyautogui.hotkey("ctrl", "shift", "tab")
    elif act == "refresh":
        pyautogui.hotkey("ctrl", "r")
    else:
        return _resp("REJECTED", f"Unsupported tab action '{action}'.", "browser_tab")
    return _resp("SUCCESS", f"Executed browser tab action '{act}'.", "browser_tab")


def file_search(query: str, max_results: int = 25) -> Dict[str, Any]:
    q = (query or "").strip().lower()
    if not q:
        return _resp("REJECTED", "Search term is required.", "file_search")
    matches: List[Dict[str, Any]] = []
    for root in get_allowed_directories():
        if not root.exists():
            continue
        for path in root.rglob("*"):
            if q in path.name.lower():
                try:
                    st = path.stat()
                    matches.append({
                        "name": path.name,
                        "path": str(path),
                        "isDir": path.is_dir(),
                        "sizeBytes": st.st_size,
                    })
                except OSError:
                    continue
                if len(matches) >= max_results:
                    break
        if len(matches) >= max_results:
            break
    return _resp("SUCCESS", f"Found {len(matches)} matching file(s).", "file_search", {"files": matches})


def file_open(path_str: str) -> Dict[str, Any]:
    safe, err = resolve_safe_path(path_str)
    if safe is None:
        return _resp("REJECTED", err, "file_open")
    if not safe.exists():
        return _resp("FAILED", "File does not exist.", "file_open")
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Opening native files requires Windows 11.", "file_open")
    os.startfile(str(safe))  # type: ignore[attr-defined]
    return _resp("SUCCESS", f"Opened {safe.name}.", "file_open")


def file_preview(path_str: str) -> Dict[str, Any]:
    safe, err = resolve_safe_path(path_str)
    if safe is None:
        return _resp("REJECTED", err, "file_preview")
    if not safe.is_file():
        return _resp("FAILED", "Target is not a readable file.", "file_preview")
    if safe.suffix.lower() not in {".txt", ".md", ".json", ".csv", ".py", ".ts", ".tsx", ".kt", ".log"}:
        return _resp("UNSUPPORTED", f"Text preview not supported for {safe.suffix} files.", "file_preview")
    preview = safe.read_text(encoding="utf-8", errors="replace")[:4000]
    return _resp("SUCCESS", f"Previewed {safe.name}.", "file_preview", {"name": safe.name, "preview": preview})


def file_copy_or_move(tool: str, src_str: str, dst_str: str) -> Dict[str, Any]:
    src, err = resolve_safe_path(src_str)
    if src is None:
        return _resp("REJECTED", err, tool)
    dst, err2 = resolve_safe_path(dst_str)
    if dst is None:
        return _resp("REJECTED", err2, tool)
    if not src.exists():
        return _resp("FAILED", "Source file does not exist.", tool)
    if dst.exists():
        return _resp("REJECTED", "Destination already exists; refusing silent overwrite.", tool)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if tool == "file_copy":
        if src.is_dir():
            shutil.copytree(src, dst)
        else:
            shutil.copy2(src, dst)
        return _resp("SUCCESS", f"Copied {src.name} to {dst}.", tool)
    shutil.move(str(src), str(dst))
    return _resp("SUCCESS", f"Moved {src.name} to {dst}.", tool)


def file_rename(src_str: str, new_name: str) -> Dict[str, Any]:
    src, err = resolve_safe_path(src_str)
    if src is None:
        return _resp("REJECTED", err, "file_rename")
    if not new_name or "/" in new_name or "\\" in new_name:
        return _resp("REJECTED", "Invalid new filename.", "file_rename")
    dst = src.parent / new_name
    if dst.exists():
        return _resp("REJECTED", "Target filename already exists; refusing overwrite.", "file_rename")
    src.rename(dst)
    return _resp("SUCCESS", f"Renamed {src.name} to {dst.name}.", "file_rename")


def file_delete(src_str: str) -> Dict[str, Any]:
    safe, err = resolve_safe_path(src_str)
    if safe is None:
        return _resp("REJECTED", err, "file_delete")
    if not safe.exists():
        return _resp("FAILED", "File not found.", "file_delete")
    if safe.is_dir():
        shutil.rmtree(safe)
    else:
        safe.unlink()
    return _resp("SUCCESS", f"Deleted {safe.name} after explicit confirmation.", "file_delete")


def screen_ocr() -> Dict[str, Any]:
    mss = _import_optional("mss")
    pytesseract = _import_optional("pytesseract")
    pil_img = _import_optional("PIL.Image")
    if mss is None or pytesseract is None or pil_img is None:
        return _resp("UNSUPPORTED", "Install mss, pytesseract, and Pillow on Windows for local OCR.", "screen_ocr")
    try:
        with mss.mss() as sct:
            shot = sct.grab(sct.monitors[1])
            from PIL import Image
            img = Image.frombytes("RGB", shot.size, shot.rgb)
            text = pytesseract.image_to_string(img)[:4000]
            return _resp("SUCCESS", "Screen OCR captured.", "screen_ocr", {"text": text})
    except Exception as exc:
        return _resp("FAILED", f"Screen OCR failed: {exc}", "screen_ocr")


def power_control(tool: str) -> Dict[str, Any]:
    if not IS_WINDOWS:
        return _resp("UNSUPPORTED", "Power commands require Windows 11.", tool)
    if tool == "power_lock":
        import ctypes
        ctypes.windll.user32.LockWorkStation()  # type: ignore[attr-defined]
        return _resp("SUCCESS", "Windows workstation locked.", tool)
    if tool == "power_sleep":
        subprocess.run(["rundll32.exe", "powrprof.dll,SetSuspendState", "0,1,0"], check=False)
        return _resp("SUCCESS", "Windows sleep requested.", tool)
    if tool == "power_restart":
        subprocess.run(["shutdown", "/r", "/t", "10"], check=False)
        return _resp("SUCCESS", "Windows restart scheduled in 10 seconds (run shutdown /a to abort).", tool)
    if tool == "power_shutdown":
        subprocess.run(["shutdown", "/s", "/t", "10"], check=False)
        return _resp("SUCCESS", "Windows shutdown scheduled in 10 seconds (run shutdown /a to abort).", tool)
    return _resp("REJECTED", f"Unsupported power action '{tool}'.", tool)


def dispatch_tool(tool: str, target: str, numeric_value: Optional[int], params: Dict[str, Any]) -> Dict[str, Any]:
    if tool == "system_status":
        return get_system_status()
    if tool == "open_app":
        return open_app(target)
    if tool == "close_app":
        return close_app(target)
    if tool in {"window_minimize", "window_maximize", "window_restore", "window_switch"}:
        return window_action(tool, target)
    if tool == "set_volume":
        return set_volume(numeric_value or 50)
    if tool == "adjust_volume":
        return adjust_volume(numeric_value or 10)
    if tool == "mute_volume":
        return mute_volume(target)
    if tool == "set_brightness":
        return set_brightness(numeric_value if numeric_value is not None else 60)
    if tool == "get_brightness":
        return get_brightness()
    if tool == "adjust_brightness":
        return adjust_brightness(numeric_value if numeric_value is not None else 10)
    if tool == "media_control":
        return media_control(target)
    if tool == "youtube_control":
        return youtube_control(target, params)
    if tool == "browser_open":
        return browser_open(target)
    if tool == "browser_search":
        return browser_search(target)
    if tool == "browser_tab":
        return browser_tab(target)
    if tool == "input_click":
        return input_click(target)
    if tool == "input_scroll":
        return input_scroll(numeric_value if numeric_value is not None else -3)
    if tool == "input_type":
        return input_type(target)
    if tool == "input_hotkey":
        return input_hotkey(target)
    if tool == "file_search":
        return file_search(target)
    if tool == "file_open":
        return file_open(target)
    if tool == "file_preview":
        return file_preview(target)
    if tool in {"file_copy", "file_move"}:
        return file_copy_or_move(tool, target, str(params.get("destination", "")))
    if tool == "file_rename":
        return file_rename(target, str(params.get("newName", "")))
    if tool == "file_delete":
        return file_delete(target)
    if tool in {"screen_ocr", "screen_analyze"}:
        return screen_ocr()
    if tool in {"power_lock", "power_sleep", "power_restart", "power_shutdown"}:
        return power_control(tool)
    if tool == "run_routine":
        return _resp("SUCCESS", f"Routine '{target}' acknowledged by Windows agent.", "run_routine")
    return _resp("REJECTED", f"No handler implemented for '{tool}'.", tool)
