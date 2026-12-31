# JARVIS Windows 11 Automation Agent

Local Python backend that executes validated Windows 11 automation commands for the JARVIS Desktop App and authenticated remote requests.

## Security Model
- Binds to `127.0.0.1:8765` by default — never expose unauthenticated to the internet.
- Requires Bearer token authentication (`JARVIS_AGENT_TOKEN`) verified with `hmac.compare_digest`.
- Strict allowlist matching `../shared/command-schema.json`. Arbitrary AI-generated shell execution is forbidden.
- `power_shutdown`, `power_restart`, and `file_delete` return `PENDING_CONFIRM` unless explicitly confirmed.
- File actions are strictly contained to authorized directories (Desktop, Documents, Downloads by default).
- Screen capture/OCR is disabled until explicitly enabled by the owner.
- **No Ollama** dependencies or references.

## Setup (Windows 11)
```powershell
cd windows-agent
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
playwright install chromium
copy .env.example .env
# Edit .env to set JARVIS_AGENT_TOKEN
python server.py
```

## Run Validator Unit Tests
```bash
python3 -m unittest test_agent.py -v
```
