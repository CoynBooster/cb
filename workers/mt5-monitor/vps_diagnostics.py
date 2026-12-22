"""Read-only diagnostic inspector for the installed Coyn Booster Windows VPS worker.

SAFETY GUARANTEES:
- Never instantiates OutboundWorker, DemoOrderAdapter, or any trading controller.
- Never submits orders, instructions, or HTTP requests.
- Never initializes, migrates, checkpoints, or writes to SQLite journals.
- Opens outbound.sqlite and demo-intents.sqlite strictly read-only (URI mode=ro).
- Never reads or prints worker-secret.xml, passwords, tokens, full config, or raw exceptions.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
import sys
from urllib.parse import quote, urlparse

SAFE_RESULT_KEYS = (
    "status",
    "reason",
    "detail",
    "order",
    "deal",
    "analysisReason",
    "planReason",
    "netProfit",
    "originalStatus",
    "lifecycle",
    "positionId",
)
TRACKED_SOURCES = (
    "outbound_worker.py",
    "demo_order_adapter.py",
    "demo_scalper.py",
    "worker.py",
)
BLOCKING_COMMAND_STATUSES = {"PROCESSING", "UNKNOWN"}
BLOCKING_INTENT_STATUSES = {"SUBMITTING", "UNKNOWN", "PENDING", "PARTIAL"}


def mask_login(value: object) -> str:
    digits = "".join(ch for ch in str(value or "") if ch.isdigit())
    if not digits:
        return "(none)"
    return f"****{digits[-4:]}"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def open_sqlite_readonly(path: Path) -> sqlite3.Connection:
    # URI mode=ro ensures SQLite never creates, migrates, or writes to the file.
    resolved = path.resolve()
    uri = f"file:{quote(resolved.as_posix())}?mode=ro"
    return sqlite3.connect(uri, uri=True, timeout=2.0)


def iso_utc_from_ms(ms: object) -> str:
    try:
        num = float(ms)
        if num <= 0:
            return "—"
        return datetime.fromtimestamp(num / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    except Exception:
        return "—"


def iso_utc_from_sec(sec: object) -> str:
    try:
        num = float(sec)
        if num <= 0:
            return "—"
        return datetime.fromtimestamp(num, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    except Exception:
        return "—"


def inspect_processes() -> dict[str, int | str]:
    if os.name != "nt":
        return {"platform": platform.system(), "python_exe": "n/a", "terminal64_exe": "n/a"}
    counts: dict[str, int | str] = {"platform": "Windows"}
    for image, key in (("python.exe", "python_exe"), ("terminal64.exe", "terminal64_exe")):
        try:
            proc = subprocess.run(
                ["tasklist", "/FI", f"IMAGENAME eq {image}", "/NH"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            lines = [ln for ln in proc.stdout.splitlines() if image.lower() in ln.lower()]
            counts[key] = len(lines)
        except Exception:
            counts[key] = "unavailable"
    return counts


def safe_config_summary(config_path: Path) -> tuple[dict[str, object], Path | None]:
    if not config_path.is_file():
        return {"status": "CONFIG_NOT_FOUND"}, None
    try:
        raw = json.loads(config_path.read_text(encoding="utf-8-sig"))
    except Exception:
        return {"status": "CONFIG_UNREADABLE"}, None
    if not isinstance(raw, dict):
        return {"status": "CONFIG_INVALID"}, None

    app_host = "(unset)"
    raw_url = raw.get("APP_URL")
    if isinstance(raw_url, str) and raw_url.strip():
        try:
            parsed = urlparse(raw_url.strip())
            app_host = f"{parsed.scheme}://{parsed.hostname}" if parsed.hostname else "(invalid)"
        except Exception:
            app_host = "(invalid)"

    state_dir = Path(str(raw["STATE_DIRECTORY"])) if raw.get("STATE_DIRECTORY") else None
    summary: dict[str, object] = {
        "status": "OK",
        "app_origin": app_host,
        "account_masked": mask_login(raw.get("LOGIN")),
        "server": str(raw.get("SERVER") or "(unset)"),
        "symbol": str(raw.get("SYMBOL") or "(unset)"),
        "demo_risk_percent": raw.get("DEMO_RISK_PERCENT", 0.25),
        "demo_fixed_lots": raw.get("DEMO_FIXED_LOTS"),
        "demo_repeat_enabled": raw.get("DEMO_REPEAT_ENABLED", False),
        "spread_filter_enabled": raw.get("SPREAD_FILTER_ENABLED", True),
        "commission_per_lot": raw.get("COMMISSION_PER_LOT"),
        "state_directory_exists": bool(state_dir and state_dir.is_dir()),
    }
    return summary, state_dir


def inspect_outbound_db(db_path: Path) -> dict[str, object]:
    if not db_path.is_file():
        return {"exists": False}
    result: dict[str, object] = {
        "exists": True,
        "wal_present": db_path.with_name(db_path.name + "-wal").is_file(),
        "shm_present": db_path.with_name(db_path.name + "-shm").is_file(),
        "blocking_commands": [],
        "status_result_mismatches": [],
        "recent_commands": [],
        "risk": None,
        "reconciled_count": 0,
    }
    con: sqlite3.Connection | None = None
    try:
        con = open_sqlite_readonly(db_path)
        tables = {
            row[0]
            for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        result["tables"] = sorted(tables)
        if "commands" in tables:
            cols = {row[1] for row in con.execute("PRAGMA table_info(commands)").fetchall()}
            kind_expr = "kind" if "kind" in cols else "NULL AS kind"
            rows = con.execute(
                f"SELECT id, {kind_expr}, status, acknowledged, result FROM commands ORDER BY rowid DESC LIMIT 20"
            ).fetchall()
            for cmd_id, kind, status, ack, raw_res in rows:
                safe_res: dict[str, object] = {}
                if raw_res:
                    try:
                        parsed = json.loads(raw_res)
                        if isinstance(parsed, dict):
                            for k in SAFE_RESULT_KEYS:
                                if k in parsed:
                                    safe_res[k] = parsed[k]
                    except Exception:
                        safe_res = {"parse_error": True}
                entry = {
                    "id": str(cmd_id),
                    "kind": str(kind or "UNKNOWN_KIND"),
                    "row_status": str(status),
                    "acknowledged": int(ack),
                    "result": safe_res,
                }
                result["recent_commands"].append(entry)
                if str(status) in BLOCKING_COMMAND_STATUSES:
                    result["blocking_commands"].append(entry)
                res_status = safe_res.get("status")
                if res_status is not None and str(res_status) != str(status):
                    result["status_result_mismatches"].append(
                        {"id": str(cmd_id), "row_status": str(status), "result_status": str(res_status)}
                    )
        if "risk" in tables:
            r = con.execute(
                "SELECT peak, day, day_equity, week, week_equity FROM risk WHERE id=1"
            ).fetchone()
            if r:
                result["risk"] = {
                    "peak": r[0],
                    "day": r[1],
                    "day_equity": r[2],
                    "week": r[3],
                    "week_equity": r[4],
                }
        if "reconciled" in tables:
            cnt = con.execute("SELECT COUNT(*) FROM reconciled").fetchone()
            result["reconciled_count"] = int(cnt[0]) if cnt else 0
    except sqlite3.Error as exc:
        result["sqlite_error_code"] = getattr(exc, "sqlite_errorcode", "SQLITE_ERROR")
    finally:
        if con is not None:
            con.close()
    return result


def inspect_intents_db(db_path: Path) -> dict[str, object]:
    if not db_path.is_file():
        return {"exists": False}
    result: dict[str, object] = {
        "exists": True,
        "wal_present": db_path.with_name(db_path.name + "-wal").is_file(),
        "shm_present": db_path.with_name(db_path.name + "-shm").is_file(),
        "blocking_intents": [],
        "acknowledged_intents": [],
        "recent_intents": [],
    }
    con: sqlite3.Connection | None = None
    try:
        con = open_sqlite_readonly(db_path)
        tables = {
            row[0]
            for row in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
        }
        result["tables"] = sorted(tables)
        if "intents" in tables:
            rows = con.execute(
                "SELECT id, started_ms, status, broker_order, broker_deal FROM intents ORDER BY rowid DESC LIMIT 20"
            ).fetchall()
            for intent_id, started_ms, status, b_order, b_deal in rows:
                # Mask login prefix before first colon in intent_id if present.
                parts = str(intent_id).split(":", 1)
                masked_id = f"{mask_login(parts[0])}:{parts[1]}" if len(parts) == 2 else str(intent_id)
                entry = {
                    "id_masked": masked_id,
                    "started_utc": iso_utc_from_ms(started_ms),
                    "status": str(status),
                    "broker_order": str(b_order or ""),
                    "broker_deal": str(b_deal or ""),
                }
                result["recent_intents"].append(entry)
                if str(status) in BLOCKING_INTENT_STATUSES:
                    result["blocking_intents"].append(entry)
                if str(status) == "ACKNOWLEDGED":
                    result["acknowledged_intents"].append(entry)
    except sqlite3.Error as exc:
        result["sqlite_error_code"] = getattr(exc, "sqlite_errorcode", "SQLITE_ERROR")
    finally:
        if con is not None:
            con.close()
    return result


def inspect_mt5_readonly(incident_date: str, mt5_module: object | None = None) -> dict[str, object]:
    """Read-only MT5 inspection. Never logs in, passes credentials, or sends orders."""
    if mt5_module is None:
        try:
            import MetaTrader5 as mt5_module  # type: ignore
        except Exception:
            return {"available": False, "reason": "MT5_MODULE_NOT_INSTALLED"}

    out: dict[str, object] = {"available": True, "incident_date_utc": incident_date}
    initialized = False
    try:
        if not mt5_module.initialize():
            err = mt5_module.last_error()
            out["initialized"] = False
            out["last_error_code"] = int(err[0]) if isinstance(err, (tuple, list)) and err else -1
            return out
        initialized = True
        out["initialized"] = True
        acct = mt5_module.account_info()
        term = mt5_module.terminal_info()
        if acct is None or term is None:
            err = mt5_module.last_error()
            out["terminal_connected"] = False
            out["last_error_code"] = int(err[0]) if isinstance(err, (tuple, list)) and err else -1
            return out

        out["terminal_connected"] = bool(getattr(term, "connected", False))
        out["terminal_trade_allowed"] = bool(getattr(term, "trade_allowed", False))
        out["account_trade_allowed"] = bool(getattr(acct, "trade_allowed", False))
        out["account_trade_expert"] = bool(getattr(acct, "trade_expert", False))
        out["is_demo"] = getattr(acct, "trade_mode", -1) == getattr(mt5_module, "ACCOUNT_TRADE_MODE_DEMO", 0)
        out["account_masked"] = mask_login(getattr(acct, "login", ""))
        out["server"] = str(getattr(acct, "server", ""))
        out["currency"] = str(getattr(acct, "currency", ""))
        out["balance"] = getattr(acct, "balance", None)
        out["equity"] = getattr(acct, "equity", None)

        positions = mt5_module.positions_get()
        orders = mt5_module.orders_get()
        out["open_positions_count"] = len(positions) if positions is not None else "QUERY_FAILED"
        out["pending_orders_count"] = len(orders) if orders is not None else "QUERY_FAILED"

        day_start = datetime.strptime(incident_date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        day_end = day_start.replace(hour=23, minute=59, second=59)

        deals = mt5_module.history_deals_get(day_start, day_end)
        hist_orders = mt5_module.history_orders_get(day_start, day_end)
        err = mt5_module.last_error()
        out["history_last_error_code"] = int(err[0]) if isinstance(err, (tuple, list)) and err else 0

        if deals is None:
            out["deals_query_status"] = "QUERY_FAILED"
            out["deals"] = []
        else:
            out["deals_query_status"] = "OK"
            out["deals"] = [
                {
                    "time_utc": iso_utc_from_sec(getattr(d, "time", 0)),
                    "symbol": str(getattr(d, "symbol", "")),
                    "type": int(getattr(d, "type", -1)),
                    "entry": int(getattr(d, "entry", -1)),
                    "volume": float(getattr(d, "volume", 0.0)),
                    "order": str(getattr(d, "order", "")),
                    "deal": str(getattr(d, "ticket", "")),
                    "position_id": str(getattr(d, "position_id", "")),
                    "magic": int(getattr(d, "magic", 0)),
                    "comment": str(getattr(d, "comment", ""))[:40],
                    "profit": float(getattr(d, "profit", 0.0)),
                    "commission": float(getattr(d, "commission", 0.0)),
                    "swap": float(getattr(d, "swap", 0.0)),
                }
                for d in deals[-30:]
            ]

        if hist_orders is None:
            out["orders_query_status"] = "QUERY_FAILED"
            out["history_orders"] = []
        else:
            out["orders_query_status"] = "OK"
            out["history_orders"] = [
                {
                    "time_setup_utc": iso_utc_from_sec(getattr(o, "time_setup", 0)),
                    "time_done_utc": iso_utc_from_sec(getattr(o, "time_done", 0)),
                    "symbol": str(getattr(o, "symbol", "")),
                    "type": int(getattr(o, "type", -1)),
                    "state": int(getattr(o, "state", -1)),
                    "volume_initial": float(getattr(o, "volume_initial", 0.0)),
                    "order": str(getattr(o, "ticket", "")),
                    "position_id": str(getattr(o, "position_id", "")),
                    "magic": int(getattr(o, "magic", 0)),
                    "comment": str(getattr(o, "comment", ""))[:40],
                }
                for o in hist_orders[-30:]
            ]
    except Exception:
        out["mt5_probe_status"] = "UNAVAILABLE"
    finally:
        if initialized:
            try:
                mt5_module.shutdown()
            except Exception:
                pass
    return out


def collect_diagnostics(
    install_dir: Path,
    *,
    incident_date: str = "2026-12-22",
    include_mt5: bool = True,
    mt5_module: object | None = None,
) -> dict[str, object]:
    app_dir = install_dir / "app"
    sources: dict[str, object] = {}
    for name in TRACKED_SOURCES:
        fp = app_dir / name
        if fp.is_file():
            sources[name] = {"bytes": fp.stat().st_size, "sha256": sha256_file(fp)}
        else:
            sources[name] = {"missing": True}

    cfg_summary, state_dir = safe_config_summary(install_dir / "config.json")
    outbound_info = inspect_outbound_db(state_dir / "outbound.sqlite") if state_dir else {"exists": False}
    intents_info = inspect_intents_db(state_dir / "demo-intents.sqlite") if state_dir else {"exists": False}

    report: dict[str, object] = {
        "generated_utc": datetime.now(tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"),
        "hostname": platform.node(),
        "install_dir_exists": install_dir.is_dir(),
        "processes": inspect_processes(),
        "installed_sources": sources,
        "config_summary": cfg_summary,
        "outbound_sqlite": outbound_info,
        "demo_intents_sqlite": intents_info,
    }
    if include_mt5:
        report["mt5_readonly"] = inspect_mt5_readonly(incident_date, mt5_module=mt5_module)
    return report


def format_report(report: dict[str, object]) -> str:
    lines = [
        "============================================================",
        "  COYN BOOSTER — READ-ONLY WINDOWS VPS DIAGNOSTIC REPORT",
        "============================================================",
        f"Generated:  {report.get('generated_utc')}",
        f"Hostname:   {report.get('hostname')}",
        f"Processes:  {json.dumps(report.get('processes'))}",
        "",
        "[1] SAFE CONFIG SUMMARY (secrets excluded)",
        json.dumps(report.get("config_summary"), indent=2),
        "",
        "[2] INSTALLED SOURCE HASHES",
        json.dumps(report.get("installed_sources"), indent=2),
        "",
        "[3] OUTBOUND.SQLITE (READ-ONLY)",
        json.dumps(report.get("outbound_sqlite"), indent=2),
        "",
        "[4] DEMO-INTENTS.SQLITE (READ-ONLY)",
        json.dumps(report.get("demo_intents_sqlite"), indent=2),
    ]
    if "mt5_readonly" in report:
        lines.extend([
            "",
            "[5] MT5 READ-ONLY TERMINAL & HISTORY CHECK",
            json.dumps(report.get("mt5_readonly"), indent=2),
        ])
    lines.append("============================================================")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only Coyn Booster Windows VPS diagnostics")
    default_root = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "CoynBoosterOutbound"
    parser.add_argument("--install-dir", type=Path, default=default_root)
    parser.add_argument("--incident-date", default="2026-12-22")
    parser.add_argument("--skip-mt5", action="store_true")
    parser.add_argument("--out", type=Path, default=None)
    args = parser.parse_args(argv)

    report = collect_diagnostics(
        args.install_dir,
        incident_date=args.incident_date,
        include_mt5=not args.skip_mt5,
    )
    text = format_report(report)
    print(text)
    if args.out is not None:
        args.out.write_text(text + "\n", encoding="utf-8")
        print(f"\nSaved redacted report to: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
