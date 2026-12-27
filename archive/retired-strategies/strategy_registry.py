"""Private local PDF/rule registry; extraction/approval/evaluation, no broker/AI calls.

PDF extraction is text indexing, NOT automatic discovery of profitable rules or
model retraining. Review/edit rules with page evidence before explicit approval.
Never expose a local owner argument as a trusted browser authentication boundary.
"""
import hashlib
import json
from pathlib import Path
import sqlite3

FIELDS = {"ema9", "ema21", "rsi14", "atr", "close", "priorHigh", "priorLow"}
OPS = {"gt", "lt", "gte", "lte"}


def validate_strategy(value, page_count):
    if not isinstance(value, dict) or set(value) != {"name", "timeframe", "side", "rules", "sourcePages"}:
        raise ValueError("Exact strategy schema required.")
    if not isinstance(value["name"], str) or not 1 <= len(value["name"]) <= 120 or value["timeframe"] not in {"M1", "M5"} or value["side"] not in {"BUY", "SELL"}:
        raise ValueError("Invalid strategy identity.")
    pages = value["sourcePages"]
    if not isinstance(pages, list) or not pages or any(type(p) is not int or not 1 <= p <= page_count for p in pages):
        raise ValueError("Cite valid document page numbers.")
    if not isinstance(value["rules"], list) or not 1 <= len(value["rules"]) <= 12:
        raise ValueError("One to twelve deterministic comparison rules required.")
    import math
    for rule in value["rules"]:
        if not isinstance(rule, dict) or set(rule) != {"field", "op", "value", "evidence"} or rule["field"] not in FIELDS or rule["op"] not in OPS:
            raise ValueError("Unknown rule or operator; no executable expressions allowed.")
        rhs = rule["value"]
        valid_rhs = rhs in FIELDS if isinstance(rhs, str) else type(rhs) in (int, float) and math.isfinite(rhs)
        if not valid_rhs:
            raise ValueError("Rule RHS must be a known feature or finite number.")
        if not isinstance(rule["evidence"], str) or not 5 <= len(rule["evidence"]) <= 1000:
            raise ValueError("Each rule needs source evidence and a reviewed interpretation.")
    return value


class StrategyRegistry:
    def __init__(self, database):
        self.db = sqlite3.connect(database)
        self.db.executescript("""
          CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,owner TEXT NOT NULL,name TEXT NOT NULL,pages TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL,document TEXT NOT NULL,version INTEGER NOT NULL,rules TEXT NOT NULL,approved_hash TEXT,UNIQUE(document,version));
        """)
        self.db.commit()

    def close(self): self.db.close()

    def add_pdf(self, owner, filename):
        """Reads an explicit local PDF path, never URL or arbitrary shell instructions."""
        path = Path(filename)
        data = path.read_bytes()
        if not data.startswith(b"%PDF-") or not 1 <= len(data) <= 10 * 1024 * 1024:
            raise ValueError("A local PDF up to 10 MiB is required.")
        from pypdf import PdfReader
        import io
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted or not 1 <= len(reader.pages) <= 250:
            raise ValueError("Unencrypted PDF of at most 250 pages required.")
        pages = []
        for page in reader.pages:
            text = page.extract_text() or ""
            if len(text) > 100000: raise ValueError("Page text exceeds limit.")
            pages.append(text)
        if sum(map(len, pages)) > 2_000_000: raise ValueError("Extracted text exceeds limit.")
        return self.add_text_pages(owner, path.name, pages, hashlib.sha256(data).hexdigest())

    def add_text_pages(self, owner, name, pages, document_hash):
        if not isinstance(owner, str) or not owner or not isinstance(pages, list) or not pages or any(not isinstance(p, str) for p in pages):
            raise ValueError("Owner and extracted pages required.")
        # Namespace a content hash by trusted owner so another owner cannot overwrite it.
        identity = hashlib.sha256(f"{owner}:{document_hash}".encode()).hexdigest()
        self.db.execute("INSERT OR IGNORE INTO documents(id,owner,name,pages) VALUES(?,?,?,?)", (identity, owner, name, json.dumps(pages)))
        self.db.commit()
        return identity

    def draft(self, owner, document, rules):
        row = self.db.execute("SELECT pages FROM documents WHERE id=? AND owner=?", (document, owner)).fetchone()
        if not row: raise ValueError("Document unavailable for this owner.")
        validate_strategy(rules, len(json.loads(row[0])))
        self.db.execute("BEGIN IMMEDIATE")
        try:
            version = self.db.execute("SELECT coalesce(max(version),0)+1 FROM drafts WHERE document=?", (document,)).fetchone()[0]
            cursor = self.db.execute("INSERT INTO drafts(owner,document,version,rules) VALUES(?,?,?,?)", (owner, document, version, json.dumps(rules, sort_keys=True, allow_nan=False)))
            self.db.commit(); return cursor.lastrowid
        except Exception: self.db.rollback(); raise

    def approve(self, owner, draft_id, *, reviewed=False):
        if reviewed is not True: raise ValueError("Explicit human strategy review required.")
        row = self.db.execute("SELECT rules FROM drafts WHERE id=? AND owner=?", (draft_id, owner)).fetchone()
        if not row: raise ValueError("Draft unavailable.")
        digest = hashlib.sha256(row[0].encode()).hexdigest()
        self.db.execute("UPDATE drafts SET approved_hash=? WHERE id=? AND owner=?", (digest, draft_id, owner)); self.db.commit()
        return digest

    def evaluate(self, owner, draft_id, features, *, timeframe, observed_ms, now_ms):
        import math
        wait = lambda reason: {"action": "WAIT", "reason": reason, "orderAuthorized": False}
        row = self.db.execute("SELECT rules,approved_hash,version FROM drafts WHERE id=? AND owner=?", (draft_id, owner)).fetchone()
        if not row or not row[1] or hashlib.sha256(row[0].encode()).hexdigest() != row[1]: return wait("Reviewed exact strategy version required.")
        strategy = json.loads(row[0])
        if strategy["timeframe"] != timeframe or type(now_ms) not in (int, float) or type(observed_ms) not in (int, float) or not math.isfinite(now_ms) or not math.isfinite(observed_ms) or not 0 <= now_ms-observed_ms <= 2000:
            return wait("Wrong timeframe or stale/future market features.")
        reasons = []
        for rule in strategy["rules"]:
            lhs = features.get(rule["field"])
            rhs = features.get(rule["value"]) if isinstance(rule["value"], str) else rule["value"]
            if type(lhs) not in (int, float) or type(rhs) not in (int, float) or not math.isfinite(lhs) or not math.isfinite(rhs): return wait("Required finite features missing.")
            matched = {"gt": lhs > rhs, "lt": lhs < rhs, "gte": lhs >= rhs, "lte": lhs <= rhs}[rule["op"]]
            if not matched: return wait("A required reviewed rule did not match.")
            reasons.append({"field": rule["field"], "op": rule["op"], "rhs": rule["value"], "evidence": rule["evidence"]})
        return {"action": strategy["side"], "reason": "All reviewed deterministic comparisons matched; risk/execution approval still required.",
                "draftId": draft_id, "version": row[2], "strategyHash": row[1], "matchedRules": reasons, "orderAuthorized": False}
