"""Tests for read-only Windows VPS diagnostics (vps_diagnostics.py)."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

import vps_diagnostics as diag


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class VpsDiagnosticsTests(unittest.TestCase):
    def test_readonly_inspection_never_modifies_journals_or_leaks_secrets(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            app_dir = root / "app"
            state_dir = root / "state"
            app_dir.mkdir()
            state_dir.mkdir()

            (app_dir / "outbound_worker.py").write_text("# sample worker\n", encoding="utf-8")
            (root / "worker-secret.xml").write_text("SUPER_SECRET_TOKEN_cbvps_1234567890", encoding="utf-8")
            (root / "config.json").write_text(
                json.dumps(
                    {
                        "APP_URL": "https://cb-3gcb.onrender.com/secret-path?x=1",
                        "LOGIN": "486509839",
                        "SERVER": "Exness-MT5Trial10",
                        "SYMBOL": "XAUUSD",
                        "STATE_DIRECTORY": str(state_dir),
                        "COMMISSION_PER_LOT": 7.0,
                        "DEMO_RISK_PERCENT": 0.5,
                        "DEMO_REPEAT_ENABLED": True,
                        "PASSWORD": "NEVER_PRINT_THIS_PASSWORD",
                    }
                ),
                encoding="utf-8",
            )

            outbound_db = state_dir / "outbound.sqlite"
            con = sqlite3.connect(outbound_db)
            con.executescript(
                """
                CREATE TABLE commands(id TEXT PRIMARY KEY, status TEXT NOT NULL, result TEXT, acknowledged INTEGER NOT NULL DEFAULT 0, kind TEXT);
                CREATE TABLE risk(id INTEGER PRIMARY KEY CHECK(id=1), peak REAL NOT NULL, day TEXT NOT NULL, day_equity REAL NOT NULL, week TEXT NOT NULL, week_equity REAL NOT NULL);
                CREATE TABLE reconciled(command_id TEXT PRIMARY KEY, receipt TEXT NOT NULL);
                """
            )
            con.execute(
                "INSERT INTO commands(id,status,result,acknowledged,kind) VALUES(?,?,?,?,?)",
                (
                    "16bc6364-1ec3-4be1-8dfa-35abc10d562f",
                    "REVIEWED_NO_ORDER",
                    json.dumps({"status": "UNKNOWN", "reason": "UNCERTAIN", "order": "", "deal": ""}),
                    1,
                    "DEMO_ENTRY",
                ),
            )
            con.execute(
                "INSERT INTO risk VALUES(1, 502.61, '2026-12-22', 500.0, '2026-W52', 500.0)"
            )
            con.commit()
            con.close()

            intents_db = state_dir / "demo-intents.sqlite"
            icon = sqlite3.connect(intents_db)
            icon.execute(
                "CREATE TABLE intents (id TEXT PRIMARY KEY, started_ms INTEGER NOT NULL, status TEXT NOT NULL, broker_order TEXT, broker_deal TEXT)"
            )
            icon.execute(
                "INSERT INTO intents VALUES(?,?,?,?,?)",
                ("486509839:Exness-MT5Trial10:XAUUSD:m1-breakout-v1:1797959760:BUY", 1797959821970, "UNKNOWN", "", ""),
            )
            icon.commit()
            icon.close()

            before_outbound = _sha256(outbound_db)
            before_intents = _sha256(intents_db)

            report = diag.collect_diagnostics(root, incident_date="2026-12-22", include_mt5=False)
            text = diag.format_report(report)

            # Files must be byte-for-byte untouched (read-only guarantee)
            self.assertEqual(before_outbound, _sha256(outbound_db))
            self.assertEqual(before_intents, _sha256(intents_db))

            # Secrets & full login must never appear
            self.assertNotIn("SUPER_SECRET_TOKEN", text)
            self.assertNotIn("NEVER_PRINT_THIS_PASSWORD", text)
            self.assertNotIn("486509839", text)
            self.assertNotIn("secret-path", text)
            self.assertIn("****9839", text)

            # Must flag both status/result mismatch AND independent demo-intents lock
            self.assertEqual(len(report["outbound_sqlite"]["status_result_mismatches"]), 1)
            self.assertEqual(len(report["demo_intents_sqlite"]["blocking_intents"]), 1)
            self.assertEqual(report["demo_intents_sqlite"]["blocking_intents"][0]["status"], "UNKNOWN")

    def test_missing_state_files_do_not_create_empty_databases(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            state_dir = root / "state"
            state_dir.mkdir()
            (root / "config.json").write_text(
                json.dumps({"LOGIN": "123456", "SERVER": "Demo", "SYMBOL": "XAUUSD", "STATE_DIRECTORY": str(state_dir)}),
                encoding="utf-8",
            )
            report = diag.collect_diagnostics(root, include_mt5=False)
            self.assertFalse(report["outbound_sqlite"]["exists"])
            self.assertFalse(report["demo_intents_sqlite"]["exists"])
            self.assertFalse((state_dir / "outbound.sqlite").exists())
            self.assertFalse((state_dir / "demo-intents.sqlite").exists())


if __name__ == "__main__":
    unittest.main()
