"""Authenticated local FastAPI server for the JARVIS Windows 11 Automation Agent.

Security rules:
- Binds strictly to 127.0.0.1 by default (never expose unauthenticated to the internet).
- Requires timing-safe Bearer token authentication on all command endpoints.
- Validates every tool against shared/command-schema.json allowlist.
- Never executes arbitrary shell commands.
"""

from __future__ import annotations

import hmac
import os
import platform
from typing import Any, Dict, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from handlers import dispatch_tool, get_system_status
from validator import ALLOWED_APPS, ALLOWED_TOOLS, SENSITIVE_TOOLS, validate_command

load_dotenv()

AGENT_TOKEN = os.getenv("JARVIS_AGENT_TOKEN", "").strip()
ALLOWED_ORIGINS = [
    o.strip()
    for o in os.getenv("JARVIS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
    if o.strip()
]

state: Dict[str, Any] = {
    "paused": os.getenv("JARVIS_START_PAUSED", "false").lower() == "true",
    "allow_screen_capture": os.getenv("JARVIS_ALLOW_SCREEN_CAPTURE", "false").lower() == "true",
}

app = FastAPI(title="JARVIS Windows 11 Automation Agent", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type"],
)


class CommandRequest(BaseModel):
    toolName: str = Field(..., min_length=1, max_length=64)
    target: str = Field(default="", max_length=500)
    numericValue: Optional[int] = Field(default=None, ge=-100, le=100)
    params: Dict[str, Any] = Field(default_factory=dict)
    confirmed: bool = Field(default=False)


class LegacyCommandRequest(BaseModel):
    action: str = Field(..., min_length=1, max_length=64)
    target: str = Field(default="", max_length=500)
    value: Optional[int] = Field(default=None, ge=-100, le=100)
    confirmed: bool = Field(default=False)


class SafetyToggleRequest(BaseModel):
    paused: Optional[bool] = None
    allowScreenCapture: Optional[bool] = None


def map_legacy_action(action: str, target: str = "", value: Optional[int] = None) -> tuple[str, str, Optional[int]]:
    """Map Android WindowsCompanionClient.kt payloads to strict allowlisted tool names."""
    act = (action or "").strip().lower()
    tgt = (target or "").strip()
    if act == "power":
        power_map = {
            "lock": "power_lock",
            "sleep": "power_sleep",
            "restart": "power_restart",
            "reboot": "power_restart",
            "shutdown": "power_shutdown",
            "shut_down": "power_shutdown",
        }
        return power_map.get(tgt.lower(), act), "windows", value
    aliases = {
        "volume": "set_volume",
        "brightness": "set_brightness",
        "mute": "mute_volume",
        "media": "media_control",
        "youtube": "youtube_control",
        "search": "browser_search",
        "open_url": "browser_open",
        "app": "open_app",
        "status": "system_status",
    }
    return aliases.get(act, act), tgt, value


def verify_token(authorization: Optional[str] = Header(default=None)) -> None:
    if not AGENT_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Agent token not configured. Set JARVIS_AGENT_TOKEN or launch from the JARVIS Desktop app.",
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing Bearer token.")
    provided = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(provided, AGENT_TOKEN):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid pairing token.")


@app.get("/health")
def health() -> Dict[str, Any]:
    return {
        "ok": True,
        "service": "jarvis-windows-agent",
        "platform": platform.system(),
        "paused": state["paused"],
        "screenCaptureEnabled": state["allow_screen_capture"],
        "tokenConfigured": bool(AGENT_TOKEN),
    }


@app.get("/capabilities", dependencies=[Depends(verify_token)])
def capabilities() -> Dict[str, Any]:
    return {
        "allowedTools": sorted(ALLOWED_TOOLS),
        "sensitiveTools": sorted(SENSITIVE_TOOLS),
        "allowedApps": sorted(ALLOWED_APPS.keys()),
        "paused": state["paused"],
        "screenCaptureEnabled": state["allow_screen_capture"],
    }


@app.get("/telemetry", dependencies=[Depends(verify_token)])
def telemetry() -> Dict[str, Any]:
    return get_system_status()


@app.post("/safety", dependencies=[Depends(verify_token)])
def update_safety(body: SafetyToggleRequest) -> Dict[str, Any]:
    if body.paused is not None:
        state["paused"] = body.paused
    if body.allowScreenCapture is not None:
        state["allow_screen_capture"] = body.allowScreenCapture
    return {
        "status": "SUCCESS",
        "paused": state["paused"],
        "screenCaptureEnabled": state["allow_screen_capture"],
    }


@app.post("/execute", dependencies=[Depends(verify_token)])
def execute_command(body: CommandRequest) -> Dict[str, Any]:
    check = validate_command(
        tool_name=body.toolName,
        target=body.target,
        numeric_value=body.numericValue,
        params=body.params,
        confirmed=body.confirmed,
        paused=state["paused"],
        allow_screen_capture=state["allow_screen_capture"],
    )
    if not check.valid:
        return {
            "status": check.status,
            "message": check.message,
            "toolName": body.toolName,
            "requiresConfirmation": check.status == "PENDING_CONFIRM",
        }
    return dispatch_tool(
        tool=body.toolName.strip().lower(),
        target=check.normalized_target,
        numeric_value=check.numeric_value,
        params=body.params,
    )


@app.get("/api/status", dependencies=[Depends(verify_token)])
def api_status() -> Dict[str, Any]:
    """Authenticated compatibility status endpoint for Android WindowsCompanionClient."""
    status_resp = get_system_status()
    data = status_resp.get("data", {}) if isinstance(status_resp, dict) else {}
    gpu = data.get("gpu") if isinstance(data.get("gpu"), dict) else {}
    return {
        "ok": True,
        "status": "ONLINE",
        "os": data.get("os", platform.system()),
        "is_windows": bool(data.get("isWindows", False)),
        "paused": state["paused"],
        "cpu_percent": int(round(data["cpuPercent"])) if isinstance(data.get("cpuPercent"), (int, float)) else -1,
        "gpu_percent": int(gpu["utilizationPercent"]) if isinstance(gpu.get("utilizationPercent"), (int, float)) else -1,
        "ram_percent": int(round(data["ramPercent"])) if isinstance(data.get("ramPercent"), (int, float)) else -1,
        "ram_used_gb": data.get("ramUsedGb"),
        "ram_total_gb": data.get("ramTotalGb"),
        "battery_percent": data.get("batteryPercent"),
    }


@app.post("/api/execute", dependencies=[Depends(verify_token)])
def api_execute_legacy(body: LegacyCommandRequest) -> Dict[str, Any]:
    """Authenticated compatibility command endpoint for Android WindowsCompanionClient."""
    tool_name, mapped_target, mapped_value = map_legacy_action(body.action, body.target, body.value)
    check = validate_command(
        tool_name=tool_name,
        target=mapped_target,
        numeric_value=mapped_value,
        confirmed=body.confirmed,
        paused=state["paused"],
        allow_screen_capture=state["allow_screen_capture"],
    )
    if not check.valid:
        return {
            "status": check.status,
            "message": check.message,
            "toolName": tool_name,
            "requiresConfirmation": check.status == "PENDING_CONFIRM",
        }
    return dispatch_tool(
        tool=tool_name,
        target=check.normalized_target,
        numeric_value=check.numeric_value,
        params={},
    )


@app.get("/pair-info", dependencies=[Depends(verify_token)])
def pair_info() -> Dict[str, Any]:
    """Authenticated pairing metadata (never reveals the raw bearer token)."""
    host = os.getenv("JARVIS_AGENT_HOST", "127.0.0.1")
    port = int(os.getenv("JARVIS_AGENT_PORT", "8765"))
    masked = f"{AGENT_TOKEN[:4]}••••{AGENT_TOKEN[-4:]}" if len(AGENT_TOKEN) >= 12 else "Configured"
    return {
        "host": host,
        "port": port,
        "tokenHint": masked,
        "platform": platform.system(),
        "allowedApps": sorted(ALLOWED_APPS.keys()),
        "allowedTools": sorted(ALLOWED_TOOLS),
    }


if __name__ == "__main__":
    import uvicorn

    host = os.getenv("JARVIS_AGENT_HOST", "127.0.0.1")
    port = int(os.getenv("JARVIS_AGENT_PORT", "8765"))
    uvicorn.run(app, host=host, port=port, log_level="info")
