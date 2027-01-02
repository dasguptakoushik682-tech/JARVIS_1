@echo off
setlocal EnableDelayedExpansion
title JARVIS Windows 11 Automation Agent

cd /d "%~dp0"
echo ======================================================
echo   JARVIS Windows 11 Automation Agent Launcher
echo ======================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Python 3 is not installed or not in PATH.
    echo Please install Python 3.11+ from https://www.python.org/downloads/
    echo Make sure to check "Add Python to PATH" during installation.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/4] Creating local Python virtual environment...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
)

echo [2/4] Activating environment and checking dependencies...
call ".venv\Scripts\activate.bat"
python -m pip install --upgrade pip >nul
pip install -r requirements.txt
if errorlevel 1 (
    echo [WARNING] Some optional packages failed to install. Core agent may still run.
)

if not exist ".env" (
    echo [3/4] Generating secure pairing token in .env...
    for /f "delims=" %%T in ('python -c "import secrets; print(secrets.token_urlsafe(32))"') do set "NEW_TOKEN=%%T"
    (
        echo JARVIS_AGENT_HOST=127.0.0.1
        echo JARVIS_AGENT_PORT=8765
        echo JARVIS_AGENT_TOKEN=!NEW_TOKEN!
        echo JARVIS_ALLOW_SCREEN_CAPTURE=false
    ) > ".env"
    echo Created .env with a private pairing token. Never share this token publicly!
) else (
    echo [3/4] Found existing .env configuration (preserving your pairing token).
)

echo.
echo [4/4] Starting JARVIS Windows Agent on http://127.0.0.1:8765 ...
echo Leave this window open while using JARVIS Desktop or pairing over HTTPS tunnel.
echo Press Ctrl+C to stop the agent.
echo.
python server.py
pause
