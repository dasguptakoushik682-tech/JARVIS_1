# Windows 11 Build & Setup Guide (`desktop/` + `windows-agent/`)

## 1. Prerequisites (on Windows 11)
- Node.js 20+ (LTS)
- Python 3.11+
- Optional: NVIDIA driver (`nvidia-smi`) for RTX 3080 Ti GPU telemetry
- Optional: Tesseract OCR installed for local screen OCR

## 2. Setup the Python Windows Automation Agent
```powershell
cd windows-agent
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium
copy .env.example .env
```
*(When launched from the Electron Desktop app, a cryptographically random `JARVIS_AGENT_TOKEN` is generated automatically and protected with Windows DPAPI via Electron `safeStorage`.)*

To run unit tests:
```powershell
python -m unittest test_agent.py -v
```

## 3. Build & Run the Electron Desktop App
```powershell
cd desktop
npm install
npm run build
npm start
```

## 4. Package Windows 11 Installer (`.exe`)
```powershell
cd desktop
npm run package:win
```
Installer output: `desktop/release/`.

## Security Notes
- Local agent binds to `127.0.0.1:8765` only.
- Arbitrary AI-generated shell execution is forbidden.
- Shutdown, restart, and file deletion always require explicit confirmation.
- Closing the main window minimizes JARVIS to the Windows system tray; use **Exit JARVIS Completely** in the tray menu to stop background operation.
