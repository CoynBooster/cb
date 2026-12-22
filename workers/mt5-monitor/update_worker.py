"""Safe Windows VPS updater for Coyn Booster All-Bundle Scalper.

Preserves config.json, worker-secret.xml, and both SQLite journals.
"""
import hashlib
import json
import os
import shutil
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    root = Path(os.environ.get("LOCALAPPDATA", "")) / "CoynBoosterOutbound"
    app = root / "app"
    state = root / "state"
    manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    if not app.is_dir():
        print("STOP: Installed worker folder not found at", app)
        return 1

    # Ensure worker is stopped before replacing scripts
    lock_path = state / "worker.lock"
    if lock_path.exists() and os.name == "nt":
        import msvcrt
        with lock_path.open("r+b") as lock:
            try:
                msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
                msvcrt.locking(lock.fileno(), msvcrt.LK_UNLCK, 1)
            except OSError:
                print("STOP: Worker is still running. Press Ctrl+C in the worker window, then run UPDATE-WORKER.cmd again.")
                return 1

    for name, expected in manifest["files"].items():
        src = HERE / name
        if not src.is_file() or sha256(src) != expected:
            print("STOP: Package verification failed for", name)
            return 1
        compile(src.read_bytes(), name, "exec")

    backup = Path(tempfile.mkdtemp(prefix="worker-backup-", dir=state if state.is_dir() else root))
    for name in manifest["files"]:
        dst = app / name
        if dst.is_file():
            shutil.copy2(dst, backup / name)
        tmp = app / (name + ".upd.tmp")
        shutil.copyfile(HERE / name, tmp)
        tmp.replace(dst)

    print("UPDATE COMPLETE!")
    print("Previous scripts backed up to:", backup)
    print("Your config.json, worker-secret.xml, and trade journals were NOT modified.")
    print("You can now start the worker again with Start-Outbound.ps1 -AllowOneShotDemoOrders")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
