"""Generate source-only configuration/asset inventories; never read runtime env values."""
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = {"node_modules", ".git", "dist", ".output", ".vercel", "__pycache__"}
SUFFIXES = {".ts", ".tsx", ".py", ".mjs", ".ps1"}
PATTERNS = [
    r"(?:process\.env|import\.meta\.env)\.([A-Z][A-Z0-9_]*)(?![a-zA-Z0-9_])",
    r"process\.env\[[\"']([A-Z][A-Z0-9_]*)[\"']\]",
    r"(?:getenv|envValue|os\.environ\.get)\([\"']([A-Z][A-Z0-9_]*)[\"']",
    r"\$env:([A-Z][A-Z0-9_]*)(?![a-zA-Z0-9_])",
]

def main():
    inventory = {}
    for base in ("artifacts", "workers", "lib", "scripts"):
        for path in sorted((ROOT / base).rglob("*")):
            if not path.is_file() or path.suffix not in SUFFIXES or EXCLUDED.intersection(path.parts):
                continue
            if path.name == Path(__file__).name:
                continue
            text = path.read_text()
            names = set()
            for pattern in PATTERNS:
                names.update(re.findall(pattern, text))
            for array in re.findall(r"envKeys:\s*\[([^\]]*)\]", text):
                names.update(re.findall(r"[\"']([A-Z][A-Z0-9_]*)[\"']", array))
            for name in names:
                inventory.setdefault(name, set()).add(str(path.relative_to(ROOT)))
    (ROOT / "docs/ENVIRONMENT-INVENTORY.json").write_text(json.dumps(
        {key: sorted(paths) for key, paths in sorted(inventory.items())}, indent=2) + "\n")
    assets = []
    for path in sorted((ROOT / "artifacts/coyn-booster/public").rglob("*")):
        if path.is_file() and path.suffix.lower() in {".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico", ".gif"}:
            data = path.read_bytes()
            assets.append({"path": str(path.relative_to(ROOT)), "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    (ROOT / "docs/ASSET-INVENTORY.json").write_text(json.dumps(assets, indent=2) + "\n")
    print(f"Indexed {len(inventory)} environment names and {len(assets)} active public images; no runtime values read.")

if __name__ == "__main__":
    main()
