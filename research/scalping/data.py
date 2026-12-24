"""Strict bid/ask tick inputs. Never interpolates, sorts, fabricates or downloads data."""
from collections import Counter, deque
from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
import csv
import gzip
import json
import math
from pathlib import Path


def number(value, name, *, minimum=None):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value):
        raise ValueError(f'{name}: finite number required')
    if minimum is not None and value < minimum:
        raise ValueError(f'{name}: below minimum')
    return value


def utc_ms(value):
    if not isinstance(value, str): raise ValueError('UTC timestamp string required')
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.utcoffset() is None or dt.utcoffset().total_seconds() != 0:
        raise ValueError('An explicit UTC date with Z/+00:00 is required')
    return int(dt.timestamp() * 1000)


def digest(path):
    h = sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''): h.update(block)
    return h.hexdigest()


@dataclass(frozen=True)
class Tick:
    time_ms: int
    bid: float
    ask: float
    # Optional activity, NOT exchange-traded volume or aggressor direction.
    tick_volume: float | None = None


def read_ticks(path):
    opener = gzip.open if str(path).endswith('.gz') else open
    previous = None
    with opener(path, 'rt', encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if reader.fieldnames not in (['time_ms', 'bid', 'ask'], ['time_ms', 'bid', 'ask', 'tick_volume']):
            raise ValueError('Expected time_ms,bid,ask[,tick_volume] CSV header')
        for line, row in enumerate(reader, 2):
            try:
                t = int(row['time_ms']); bid = float(row['bid']); ask = float(row['ask'])
                v = float(row['tick_volume']) if row.get('tick_volume') else None
                number(bid, 'bid', minimum=0); number(ask, 'ask', minimum=0)
                if v is not None: number(v, 'activity', minimum=0)
                if t < 0 or bid <= 0 or ask < bid: raise ValueError('Invalid time or quote')
                tick = Tick(t, bid, ask, v)
                if previous and (t < previous.time_ms or tick == previous):
                    raise ValueError('Out-of-order or exact duplicate tick; source review required')
                yield tick
                previous = tick
            except (TypeError, ValueError, KeyError) as e:
                raise ValueError(f'Invalid tick at row {line}: {e}') from None


@dataclass(frozen=True)
class Bar:
    time_ms: int
    open: float
    high: float
    low: float
    close: float
    ticks: int
    contiguous: bool


class ClosedBars:
    """Bid candles. Only closes a bucket once a later bucket is observed; no gap fill."""
    def __init__(self, minutes):
        self.width = minutes * 60000
        self.current = None
        self.history = deque(maxlen=1000)
        self._closed = ()

    def update(self, tick):
        bucket = tick.time_ms // self.width * self.width
        c = self.current
        if c and bucket > c.time_ms:
            self.history.append(c)
            self._closed = tuple(self.history)
            contiguous = bucket == c.time_ms + self.width
            c = None
        else: contiguous = True
        if c is None:
            self.current = Bar(bucket, tick.bid, tick.bid, tick.bid, tick.bid, 1, contiguous)
        else:
            self.current = Bar(c.time_ms, c.open, max(c.high, tick.bid), min(c.low, tick.bid), tick.bid, c.ticks + 1, c.contiguous)
        return self._closed


def load_dataset(manifest_path):
    p = Path(manifest_path)
    m = json.loads(p.read_text(encoding='utf-8-sig'))
    for key in ('symbol', 'source', 'source_url', 'retrieved_at', 'license_note', 'shards', 'synthetic'):
        if key not in m or m[key] is None: raise ValueError(f'Dataset provenance missing: {key}')
    if m['symbol'] not in ('XAUUSD', 'NASDAQ', 'BTCUSD') or type(m['synthetic']) is not bool:
        raise ValueError('Supported canonical symbol and explicit synthetic flag required')
    if not isinstance(m['shards'], list) or not m['shards']: raise ValueError('No tick shards')
    paths = []
    for s in m['shards']:
        path = p.parent / s['path']
        if digest(path) != s['sha256']: raise ValueError('Tick file hash mismatch')
        paths.append(path)
    for key in ('source', 'source_url', 'retrieved_at', 'license_note'):
        if not isinstance(m[key], str) or not m[key].strip() or 'REPLACE_WITH' in m[key]:
            raise ValueError(f'Actual provenance required: {key}')
    utc_ms(m['retrieved_at'])
    fingerprint = sha256(json.dumps(m, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return m, paths, fingerprint


def dataset_ticks(paths):
    last = None
    for path in paths:
        for tick in read_ticks(path):
            if last and (tick.time_ms < last.time_ms or tick == last):
                raise ValueError('Overlapping/duplicate/out-of-order shards')
            yield tick
            last = tick


def audit(paths, *, start_ms=0, end_ms=2**63-1):
    years = Counter(); total = 0; first = last = None; max_gap = 0; gaps = 0; spread = 0.; max_spread = 0.
    for t in dataset_ticks(paths):
        if t.time_ms < start_ms: continue
        if t.time_ms >= end_ms: break
        if first is None: first = t.time_ms
        if last is not None:
            delta = t.time_ms-last; max_gap = max(max_gap, delta); gaps += delta > 60000
        last = t.time_ms; total += 1
        years[datetime.fromtimestamp(t.time_ms/1000, timezone.utc).year] += 1
        spread += t.ask-t.bid; max_spread = max(max_spread, t.ask-t.bid)
    if not total: raise ValueError('Empty dataset')
    return dict(ticks=total, first_ms=first, last_ms=last, ticks_by_utc_year=dict(years),
                gaps_over_60s=gaps, largest_gap_ms=max_gap, average_spread=spread/total,
                max_spread=max_spread, coverage='UNREVIEWED: gaps may be closures or missing data; never interpolated')
