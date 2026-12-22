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

    expected_files={'demo_scalper.py','demo_order_adapter.py','outbound_worker.py'}
    if set(manifest['files']) != expected_files or not (root/'config.json').is_file():
        print('STOP: Check the installed configuration and update package.')
        return 1
    state=Path(json.loads((root/'config.json').read_text(encoding='utf-8-sig'))['STATE_DIRECTORY'])
    if not state.is_dir():
        print('STOP: Installed journal folder missing.')
        return 1
    with (state/'worker.lock').open('a+b') as lock:
        if os.name=='nt':
            import msvcrt
            lock.seek(0)
            try:
                msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
            except OSError:
                print('STOP: Stop the running worker first with Ctrl+C.')
                return 1
        return install(app,state,manifest)


def install(app,state,manifest):
    for name, expected in manifest["files"].items():
        src = HERE / name
        if not src.is_file() or sha256(src) != expected:
            print("STOP: Package verification failed for", name)
            return 1
        compile(src.read_bytes(), name, "exec")

    backup = Path(tempfile.mkdtemp(prefix="worker-backup-", dir=state if state.is_dir() else root))
    for name in manifest['files']:
        shutil.copy2(app/name,backup/name)
    try:
        for name in manifest['files']:
            tmp=app/(name+'.upd.tmp')
            shutil.copyfile(HERE/name,tmp)
            tmp.replace(app/name)
    except OSError:
        for name in manifest['files']:
            shutil.copy2(backup/name,app/name)
        raise

    print("UPDATE COMPLETE!")
    print("Previous scripts backed up to:", backup)
    print("Your config.json, worker-secret.xml, and trade journals were NOT modified.")
    print("Run START-DEMO.cmd after the updated website is deployed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
