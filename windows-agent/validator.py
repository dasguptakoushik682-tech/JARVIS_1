"""Strict command validation and path safety for the JARVIS Windows 11 Agent.

Enforces an explicit allowlist matching shared/command-schema.json.
Arbitrary shell execution is permanently disabled.
"""

from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

SCHEMA_PATH = Path(__file__).resolve().parent.parent / "shared" / "command-schema.json"

DEFAULT_ALLOWED_TOOLS = frozenset({
    "open_app",
    "close_app",
    "window_minimize",
    "window_maximize",
    "window_restore",
    "window_switch",
    "set_volume",
    "adjust_volume",
    "mute_volume",
    "set_brightness",
    "get_brightness",
    "adjust_brightness",
    "media_control",
    "youtube_control",
    "browser_open",
    "browser_search",
    "browser_tab",
    "input_click",
    "input_scroll",
    "input_type",
    "input_hotkey",
    "file_search",
    "file_open",
    "file_copy",
    "file_move",
    "file_rename",
    "file_organize",
    "file_preview",
    "file_delete",
    "screen_analyze",
    "screen_ocr",
    "system_status",
    "run_routine",
    "power_lock",
    "power_sleep",
    "power_restart",
    "power_shutdown",
})

DEFAULT_SENSITIVE_TOOLS = frozenset({
    "power_restart",
    "power_shutdown",
    "file_delete",
})

DEFAULT_ALLOWED_APPS: Dict[str, str] = {
    "chrome": "chrome",
    "google chrome": "chrome",
    "edge": "msedge",
    "youtube": "https://www.youtube.com",
    "whatsapp": "whatsapp:",
    "spotify": "spotify:",
    "explorer": "explorer",
    "file explorer": "explorer",
    "notepad": "notepad",
    "calculator": "calc",
    "vscode": "code",
    "vs code": "code",
    "settings": "ms-settings:",
}


def load_schema() -> Tuple[frozenset[str], frozenset[str], Dict[str, str]]:
    if not SCHEMA_PATH.exists():
        return DEFAULT_ALLOWED_TOOLS, DEFAULT_SENSITIVE_TOOLS, dict(DEFAULT_ALLOWED_APPS)
    try:
        raw = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
        tools = frozenset(raw.get("allowedTools", DEFAULT_ALLOWED_TOOLS))
        sensitive = frozenset(raw.get("sensitiveToolsRequiringConfirmation", DEFAULT_SENSITIVE_TOOLS))
        apps = {str(k).lower(): str(v) for k, v in raw.get("allowedWindowsApps", DEFAULT_ALLOWED_APPS).items()}
        return tools, sensitive, apps
    except (OSError, json.JSONDecodeError):
        return DEFAULT_ALLOWED_TOOLS, DEFAULT_SENSITIVE_TOOLS, dict(DEFAULT_ALLOWED_APPS)


ALLOWED_TOOLS, SENSITIVE_TOOLS, ALLOWED_APPS = load_schema()

SAFE_URL_SCHEMES = frozenset({"https", "http"})
BLOCKED_SHELL_MARKERS = ("&&", "||", ";", "|", "`", "$(", "\n", "\r")
SAFE_HOTKEYS = frozenset({
    "ctrl+c",
    "ctrl+v",
    "ctrl+x",
    "ctrl+z",
    "ctrl+y",
    "ctrl+a",
    "ctrl+s",
    "ctrl+f",
    "ctrl+t",
    "ctrl+w",
    "ctrl+tab",
    "ctrl+shift+tab",
    "alt+tab",
    "win+d",
    "enter",
    "escape",
    "space",
    "tab",
})
ALLOWED_CLICK_MODES = frozenset({"", "left", "right", "double", "middle"})


@dataclass(frozen=True)
class ValidationResult:
    valid: bool
    status: str  # "OK" | "REJECTED" | "PENDING_CONFIRM"
    message: str
    normalized_target: str = ""
    numeric_value: Optional[int] = None


def validate_command(
    tool_name: str,
    target: str = "",
    numeric_value: Optional[int] = None,
    params: Optional[Dict[str, Any]] = None,
    confirmed: bool = False,
    paused: bool = False,
    allow_screen_capture: bool = False,
) -> ValidationResult:
    params = params or {}
    clean_tool = (tool_name or "").strip().lower()
    clean_target = (target or "").strip()

    if paused and clean_tool not in {"system_status"}:
        return ValidationResult(False, "REJECTED", "JARVIS Windows Agent is paused (emergency stop active).")

    if clean_tool not in ALLOWED_TOOLS:
        return ValidationResult(False, "REJECTED", f"Tool '{clean_tool}' is not in the JARVIS allowlist.")

    if len(clean_target) > 500:
        return ValidationResult(False, "REJECTED", "Command target exceeds maximum length (500 characters).")

    if clean_tool in {"screen_analyze", "screen_ocr"} and not allow_screen_capture:
        return ValidationResult(
            False,
            "REJECTED",
            "Screen capture is disabled. Enable Screen Understanding permission in JARVIS Windows settings first.",
        )

    if clean_tool in SENSITIVE_TOOLS and not confirmed:
        label = clean_tool.replace("_", " ").title()
        return ValidationResult(
            False,
            "PENDING_CONFIRM",
            f"Confirmation required on target Windows device before executing '{label}'.",
            normalized_target=clean_target,
            numeric_value=numeric_value,
        )

    if clean_tool in {"open_app", "close_app"}:
        key = clean_target.lower()
        if key not in ALLOWED_APPS:
            return ValidationResult(
                False,
                "REJECTED",
                f"Application '{clean_target}' is not in the approved app allowlist.",
            )
        return ValidationResult(True, "OK", "Valid app command.", normalized_target=key)

    if clean_tool == "browser_open":
        ok, msg = is_safe_url(clean_target)
        if not ok:
            return ValidationResult(False, "REJECTED", msg)
        return ValidationResult(True, "OK", "Valid URL.", normalized_target=clean_target)

    if clean_tool == "set_volume":
        if numeric_value is None or not (0 <= int(numeric_value) <= 100):
            return ValidationResult(False, "REJECTED", "Volume percent must be an integer between 0 and 100.")
        return ValidationResult(True, "OK", "Valid volume command.", numeric_value=int(numeric_value))

    if clean_tool == "adjust_volume":
        if numeric_value is None or not (-100 <= int(numeric_value) <= 100):
            return ValidationResult(False, "REJECTED", "Volume delta must be between -100 and 100.")
        return ValidationResult(True, "OK", "Valid volume delta.", numeric_value=int(numeric_value))

    if clean_tool == "set_brightness":
        if numeric_value is None or not (5 <= int(numeric_value) <= 100):
            return ValidationResult(False, "REJECTED", "Brightness percent must be between 5 and 100.")
        return ValidationResult(True, "OK", "Valid brightness command.", numeric_value=int(numeric_value))

    if clean_tool == "adjust_brightness":
        if numeric_value is None or not (-100 <= int(numeric_value) <= 100):
            return ValidationResult(False, "REJECTED", "Brightness delta must be between -100 and 100.")
        return ValidationResult(True, "OK", "Valid brightness delta.", numeric_value=int(numeric_value))

    if clean_tool == "input_click":
        mode = clean_target.lower()
        if mode not in ALLOWED_CLICK_MODES:
            return ValidationResult(False, "REJECTED", "Click mode must be left, right, double, or middle.")
        return ValidationResult(True, "OK", "Valid mouse click.", normalized_target=mode or "left")

    if clean_tool == "input_scroll":
        if numeric_value is None or not (-100 <= int(numeric_value) <= 100):
            return ValidationResult(False, "REJECTED", "Scroll amount must be between -100 and 100.")
        return ValidationResult(True, "OK", "Valid scroll command.", numeric_value=int(numeric_value))

    if clean_tool == "input_type":
        if not clean_target:
            return ValidationResult(False, "REJECTED", "Text to type cannot be empty.")
        if len(clean_target) > 200 or "\n" in clean_target or "\r" in clean_target:
            return ValidationResult(False, "REJECTED", "Typed text must be single-line and under 200 characters.")
        return ValidationResult(True, "OK", "Valid text input.", normalized_target=clean_target)

    if clean_tool == "input_hotkey":
        combo = clean_target.lower().replace(" ", "")
        if combo not in SAFE_HOTKEYS:
            return ValidationResult(False, "REJECTED", f"Hotkey '{clean_target}' is not in the safe allowlist.")
        return ValidationResult(True, "OK", "Valid hotkey.", normalized_target=combo)

    if clean_tool in {"browser_search", "youtube_control"}:
        if any(marker in clean_target for marker in BLOCKED_SHELL_MARKERS):
            return ValidationResult(False, "REJECTED", "Unsafe characters rejected in query.")

    return ValidationResult(True, "OK", "Command validated.", normalized_target=clean_target, numeric_value=numeric_value)


def is_safe_url(url: str) -> Tuple[bool, str]:
    try:
        parsed = urlparse(url)
    except ValueError:
        return False, "Malformed URL."
    if parsed.scheme.lower() not in SAFE_URL_SCHEMES:
        return False, f"URL scheme '{parsed.scheme}' is not allowed. Use https:// or http://."
    if not parsed.netloc:
        return False, "URL must include a hostname."
    return True, "OK"


def get_allowed_directories(extra_dirs: Optional[List[str]] = None) -> List[Path]:
    if extra_dirs:
        return [Path(d).expanduser().resolve() for d in extra_dirs if d.strip()]
    env_dirs = os.getenv("JARVIS_ALLOWED_DIRS", "").strip()
    if env_dirs:
        return [Path(d).expanduser().resolve() for d in env_dirs.split(",") if d.strip()]
    home = Path.home()
    defaults = [home / "Desktop", home / "Documents", home / "Downloads"]
    return [d.resolve() for d in defaults if d.exists()] or [home.resolve()]


def resolve_safe_path(candidate: str, allowed_dirs: Optional[List[Path]] = None) -> Tuple[Optional[Path], str]:
    if not candidate or not candidate.strip():
        return None, "File path is required."
    roots = allowed_dirs if allowed_dirs is not None else get_allowed_directories()
    try:
        resolved = Path(candidate).expanduser().resolve(strict=False)
    except OSError as exc:
        return None, f"Invalid path: {exc}"

    for root in roots:
        try:
            resolved.relative_to(root)
            return resolved, "OK"
        except ValueError:
            continue
    return None, "Access denied: path is outside authorized JARVIS directories."
