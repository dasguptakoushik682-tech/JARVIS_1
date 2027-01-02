"""Unit tests for JARVIS Windows Agent security validator and path containment."""

import tempfile
import unittest
from pathlib import Path

from validator import is_safe_url, resolve_safe_path, validate_command


class TestJarvisAgentValidator(unittest.TestCase):
    def test_rejects_arbitrary_shell_tool(self) -> None:
        res = validate_command("exec_shell", "powershell -c whoami")
        self.assertFalse(res.valid)
        self.assertEqual(res.status, "REJECTED")

    def test_allows_approved_app(self) -> None:
        res = validate_command("open_app", "Chrome")
        self.assertTrue(res.valid)
        self.assertEqual(res.normalized_target, "chrome")

    def test_rejects_unapproved_app(self) -> None:
        res = validate_command("open_app", "malicious.exe")
        self.assertFalse(res.valid)
        self.assertEqual(res.status, "REJECTED")

    def test_volume_bounds(self) -> None:
        self.assertTrue(validate_command("set_volume", numeric_value=60).valid)
        self.assertFalse(validate_command("set_volume", numeric_value=140).valid)
        self.assertFalse(validate_command("set_volume", numeric_value=-5).valid)

    def test_shutdown_requires_confirmation(self) -> None:
        pending = validate_command("power_shutdown", "windows", confirmed=False)
        self.assertFalse(pending.valid)
        self.assertEqual(pending.status, "PENDING_CONFIRM")

        ok = validate_command("power_shutdown", "windows", confirmed=True)
        self.assertTrue(ok.valid)

    def test_file_delete_requires_confirmation(self) -> None:
        pending = validate_command("file_delete", "C:\\Users\\Koushik\\Documents\\temp.txt", confirmed=False)
        self.assertEqual(pending.status, "PENDING_CONFIRM")

    def test_screen_ocr_blocked_without_permission(self) -> None:
        blocked = validate_command("screen_ocr", allow_screen_capture=False)
        self.assertEqual(blocked.status, "REJECTED")

        allowed = validate_command("screen_ocr", allow_screen_capture=True)
        self.assertTrue(allowed.valid)

    def test_emergency_pause_blocks_actions(self) -> None:
        paused = validate_command("open_app", "chrome", paused=True)
        self.assertEqual(paused.status, "REJECTED")

        status_ok = validate_command("system_status", paused=True)
        self.assertTrue(status_ok.valid)

    def test_safe_url_validation(self) -> None:
        self.assertTrue(is_safe_url("https://www.youtube.com")[0])
        self.assertFalse(is_safe_url("file:///etc/passwd")[0])
        self.assertFalse(is_safe_url("javascript:alert(1)")[0])

    def test_path_traversal_blocked(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            ok_path, _ = resolve_safe_path(str(root / "notes.txt"), [root])
            self.assertIsNotNone(ok_path)

            bad_path, msg = resolve_safe_path(str(root / ".." / ".." / "secret.txt"), [root])
            self.assertIsNone(bad_path)
            self.assertIn("Access denied", msg)

    def test_brightness_adjust_and_read(self) -> None:
        self.assertTrue(validate_command("get_brightness").valid)
        self.assertTrue(validate_command("adjust_brightness", numeric_value=15).valid)
        self.assertTrue(validate_command("adjust_brightness", numeric_value=-20).valid)
        self.assertFalse(validate_command("adjust_brightness", numeric_value=150).valid)

    def test_safe_input_controls(self) -> None:
        self.assertTrue(validate_command("input_click", "double").valid)
        self.assertFalse(validate_command("input_click", "triple_exploit").valid)
        self.assertTrue(validate_command("input_hotkey", "ctrl+c").valid)
        self.assertFalse(validate_command("input_hotkey", "win+r").valid)
        self.assertTrue(validate_command("input_type", "Hello Koushik").valid)
        self.assertFalse(validate_command("input_type", "line1\nline2").valid)

    def test_legacy_action_mapping(self) -> None:
        try:
            from server import map_legacy_action
        except ModuleNotFoundError:
            self.skipTest("fastapi/dotenv not installed in this Python runtime")
        self.assertEqual(map_legacy_action("power", "shutdown"), ("power_shutdown", "windows", None))
        self.assertEqual(map_legacy_action("volume", "", 40), ("set_volume", "", 40))
        self.assertEqual(map_legacy_action("app", "chrome"), ("open_app", "chrome", None))


if __name__ == "__main__":
    unittest.main()
