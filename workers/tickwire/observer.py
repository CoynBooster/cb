"""Checkpoint B only: outbound, header-authenticated, read-only demo observer.
No database writes, order methods, terminal manipulation or strategy activation.
"""
from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
import math
import os
import random
import re
import time
from urllib.parse import quote


class Hold(Exception):
    """Fixed safe code only. Never propagate provider bodies or credential URLs."""


def timestamp(value):
    if not isinstance(value, str):
        raise Hold('INVALID_UTC_TIME')
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if dt.utcoffset() is None:
            raise ValueError()
        return dt.timestamp()
    except (ValueError, OverflowError):
        raise Hold('INVALID_UTC_TIME') from None


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


@dataclass(repr=False, frozen=True)
class Config:
    key: str
    account: str
    login: str
    server: str
    symbols: tuple[str, ...]

    @classmethod
    def load(cls, env):
        key = env.get('TICKWIRE_API_KEY', '')
        # Defense in depth: no trade-capable key is accepted at this checkpoint.
        if not re.fullmatch(r'tw_ro_[A-Za-z0-9_-]+', key):
            raise Hold('READ_ONLY_KEY_REQUIRED')
        account = env.get('TICKWIRE_ACCOUNT_ID', '')
        login = env.get('CB_TICKWIRE_EXPECTED_LOGIN', '')
        server = env.get('CB_TICKWIRE_EXPECTED_SERVER', '')
        symbols = tuple(env.get('CB_TICKWIRE_SYMBOLS', '').split(','))
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', account) or not re.fullmatch(r'[0-9]{1,20}', login):
            raise Hold('ACCOUNT_BINDING_REQUIRED')
        if not server.strip() or len(server) > 128 or any(ord(c) < 32 for c in server):
            raise Hold('EXACT_SERVER_REQUIRED')
        if len(symbols) != 2 or len(set(symbols)) != 2 or any(not re.fullmatch(r'[A-Za-z0-9._#!+-]{1,32}', s) for s in symbols):
            raise Hold('TWO_EXACT_SYMBOLS_REQUIRED')
        if not symbols[0].startswith('XAUUSD') or not symbols[1].startswith('BTCUSD'):
            raise Hold('GOLD_AND_BITCOIN_REQUIRED')
        return cls(key, account, login, server, symbols)

    def verify(self, info):
        if not isinstance(info, dict) or info.get('platform') != 'mt5' or info.get('type') != 'ACCOUNT_TRADE_MODE_DEMO':
            raise Hold('VERIFIED_MT5_DEMO_REQUIRED')
        if str(info.get('login')) != self.login or info.get('server') != self.server:
            raise Hold('ACCOUNT_IDENTITY_MISMATCH')
        if 'exness' not in str(info.get('broker', '')).lower():
            raise Hold('EXNESS_REQUIRED_FOR_FIRST_ACCEPTANCE')
        if any(not number(info.get(k)) for k in ('balance', 'equity', 'freeMargin')):
            raise Hold('ACCOUNT_VALUES_UNAVAILABLE')


class Budget:
    """Conservative per-process weighted buckets: key20/s, account8/s.
    Leaves headroom vs documented50/20. All REST reads and socket opens share it.
    One observer per account/key; distributed limiter required before execution.
    """
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.at = clock()
        self.tokens = [40., 16.]
        self.lock = asyncio.Lock()

    def delay(self, weight):
        if not number(weight) or not 0 < weight <= 16:
            raise Hold('INVALID_REQUEST_WEIGHT')
        now = self.clock()
        elapsed = max(0, now - self.at)
        self.at = now
        for i, (cap, rate) in enumerate(((40, 20), (16, 8))):
            self.tokens[i] = min(cap, self.tokens[i] + elapsed * rate)
        wait = max(max(0., weight - self.tokens[i]) / rate for i, rate in enumerate((20, 8)))
        if not wait:
            self.tokens = [n - weight for n in self.tokens]
        return wait

    async def acquire(self, weight):
        while True:
            async with self.lock:
                wait = self.delay(weight)
            if not wait:
                return
            await asyncio.sleep(wait)


def retry_delay(headers, attempt):
    value = headers.get('retry-after', '0')
    try:
        minimum = float(value)
        if not math.isfinite(minimum) or minimum < 0:
            raise ValueError()
    except (TypeError, ValueError):
        # Never retry early when a server supplied an unrecognized constraint.
        raise Hold('UNSUPPORTED_RETRY_AFTER') from None
    return max(minimum, min(30, 2 ** min(attempt, 5))) + random.uniform(.1, .5)


@dataclass
class Metrics:
    requests: int = 0
    weighted_units_attempted: int = 0
    connects: int = 0
    rate_limits: int = 0
    frames: int = 0
    duplicates: int = 0
    resyncs: int = 0
    unsupported: int = 0
    last_error: str | None = None
    # Only actual fixed rate headers; not secret/provider-body content.
    rate_headers: dict = field(default_factory=dict)

    def headers(self, headers):
        self.rate_headers = {k: str(headers[k])[:120] for k in (
            'ratelimit-limit', 'ratelimit-remaining', 'ratelimit-reset', 'retry-after'
        ) if k in headers and re.fullmatch(r'[0-9. ]+', str(headers[k]))}


class ReadOnlyREST:
    def __init__(self, cfg, client, budget, metrics):
        self.cfg, self.client, self.budget, self.metrics = cfg, client, budget, metrics
        self.base = f'/users/current/accounts/{cfg.account}'

    async def get(self, suffix):
        # Only declared read routes. No arbitrary host/path/body/method.
        normal = suffix in ('/account-information', '/symbols', '/health')
        specification = any(suffix == f'/symbols/{quote(s, safe="")}/specification' for s in self.cfg.symbols)
        history = any(suffix == f'/historical-market-data/symbols/{quote(s, safe="")}/timeframes/{tf}/candles?limit=300'
                      for s in self.cfg.symbols for tf in ('1m', '5m'))
        if not (normal or specification or history):
            raise Hold('READ_ROUTE_NOT_ALLOWED')
        weight = 5 if history else 1
        for attempt in range(5):
            await self.budget.acquire(weight)
            self.metrics.requests += 1
            self.metrics.weighted_units_attempted += weight
            try:
                # httpx redirects OFF; fixed official host; no query credentials.
                async with self.client.stream('GET', 'https://api.tickwire.io' + self.base + suffix,
                                              headers={'auth-token': self.cfg.key}, follow_redirects=False) as r:
                    self.metrics.headers(r.headers)
                    status = r.status_code
                    if status in (401, 403, 404):
                        raise Hold('PROVIDER_AUTH_OR_ACCOUNT_UNAVAILABLE')
                    if status in (429, 502, 503, 504):
                        if status == 429:
                            self.metrics.rate_limits += 1
                        await asyncio.sleep(retry_delay(r.headers, attempt))
                        continue
                    if status != 200:
                        raise Hold('PROVIDER_READ_REJECTED')
                    chunks, size = [], 0
                    async for chunk in r.aiter_bytes():
                        size += len(chunk)
                        if size > 8 * 1024 * 1024:
                            raise Hold('READ_REPLY_TOO_LARGE')
                        chunks.append(chunk)
                    try:
                        return json.loads(b''.join(chunks))
                    except (ValueError, UnicodeError):
                        raise Hold('INVALID_READ_JSON') from None
            except Hold:
                raise
            except Exception:
                await asyncio.sleep(retry_delay({}, attempt))
        raise Hold('READ_RETRY_BUDGET_EXHAUSTED')


class Bars:
    """Provider candles are authoritative; tick-built bid candles are diagnostics.
    No invented missing bars. UTC open-time boundaries, bounded closed history.
    """
    def __init__(self, symbols):
        self.history = {(s, tf): {} for s in symbols for tf in (60, 300)}
        self.ticks = {}
        self.completed = {(s, tf): deque(maxlen=300) for s, tf in self.history}

    def candle(self, c, now):
        tf = {'1m': 60, '5m': 300}.get(c.get('timeframe'))
        key = (c.get('symbol'), tf)
        if key not in self.history:
            raise Hold('UNEXPECTED_CANDLE')
        start = timestamp(c.get('time'))
        values = [c.get(k) for k in ('open', 'high', 'low', 'close')]
        if start % tf or not all(number(n) and n > 0 for n in values):
            raise Hold('INVALID_CANDLE')
        o, h, low, close = values
        if low > min(o, close) or h < max(o, close) or low > h:
            raise Hold('INVALID_CANDLE')
        if start + tf > now:
            return  # do not treat the forming candle as closed
        book = self.history[key]
        book[start] = {'time': start, 'open': o, 'high': h, 'low': low, 'close': close}
        for old in sorted(book)[:-300]:
            del book[old]

    def tick(self, symbol, when, bid):
        for tf in (60, 300):
            key = symbol, tf
            start = math.floor(when / tf) * tf
            old = self.ticks.get(key)
            if old and when <= old['last']:
                continue
            if old and start != old['time']:
                # Only full buckets observed from their beginning are eligible.
                if old['completeStart'] and start == old['time'] + tf:
                    self.completed[key].append({k: v for k, v in old.items() if k not in ('last', 'completeStart')})
                old = None
            if old is None:
                previous = self.ticks.get(key)
                self.ticks[key] = {'time': start, 'open': bid, 'high': bid, 'low': bid,
                                   'close': bid, 'last': when,
                                   'completeStart': previous is not None and start == previous['time'] + tf}
            else:
                old.update(high=max(old['high'], bid), low=min(old['low'], bid), close=bid, last=when)

    def invalidate_ticks(self):
        self.ticks.clear()


class StreamState:
    def __init__(self, cfg, metrics):
        self.cfg, self.metrics = cfg, metrics
        self.session = None
        self.seq = None
        self.synced = False
        self.broker = False
        self.transport = False
        self.last_sync = None
        self.last_frame = None
        self.info = None
        self.health_status = None
        self.positions = {}
        self.orders = {}
        self.last_tick = {}
        self.bars = Bars(cfg.symbols)

    def subscription(self):
        return {'type': 'subscribe', 'sync': {
            'startingHistoryTime': datetime.fromtimestamp(time.time() - 86400, timezone.utc).isoformat(),
            'sessionId': self.session, 'lastSeq': self.seq},
            'marketData': [{'symbol': s, 'subscriptions': [
                {'type': 'ticks'}, {'type': 'candles', 'timeframe': '1m'},
                {'type': 'candles', 'timeframe': '5m'}]} for s in self.cfg.symbols]}

    def disconnected(self, full=False):
        self.transport = self.synced = False
        self.health_status = None
        self.bars.invalidate_ticks()
        if full:
            self.session = self.seq = None
            self.last_tick.clear()
            self.bars = Bars(self.cfg.symbols)
        # Prior account/position mirror retained as stale only; no trade code uses it.

    def apply(self, frame, now):
        if not isinstance(frame, dict):
            raise Hold('INVALID_STREAM_FRAME')
        kind, seq = frame.get('type'), frame.get('seq')
        payload = frame.get('data', frame)
        if not isinstance(payload, dict) or type(seq) is not int or seq < 0:
            raise Hold('INVALID_STREAM_FRAME')
        self.metrics.frames += 1
        if kind == 'synchronizationStarted':
            self.synced = False
            self.broker = False
            self.health_status = None
            self.info = None
            self.positions.clear()
            self.orders.clear()
            self.bars = Bars(self.cfg.symbols)
            self.last_tick.clear()
            self.session = payload.get('sessionId')
        else:
            if self.seq is not None and seq <= self.seq:
                self.metrics.duplicates += 1
                return
            if self.seq is not None and seq != self.seq + 1:
                self.disconnected(full=True)
                self.metrics.resyncs += 1
                raise Hold('STREAM_SEQUENCE_GAP')
        self.seq = seq
        self.last_frame = now
        if kind == 'warning' and (payload.get('firstMissingSeq') is not None or payload.get('code') == 'slow_consumer'):
            self.disconnected(full=True)
            self.metrics.resyncs += 1
            raise Hold('STREAM_SEQUENCE_GAP')
        if kind == 'error':
            self.metrics.unsupported += 1
            raise Hold('STREAM_SUBSCRIPTION_REJECTED')
        if kind in ('subscribed', 'resumed'):
            self.session = payload.get('sessionId', self.session)
            if kind == 'resumed':
                if self.info is None:
                    raise Hold('RESUME_WITHOUT_ACCOUNT_STATE')
                self.synced = True
                self.last_sync = now
        elif kind in ('accountInformation', 'accountInformationUpdated'):
            info = {**(self.info or {}), **payload.get('accountInformation', {})}
            self.cfg.verify(info)
            self.info = info
        elif kind == 'brokerConnectionStatus':
            self.broker = payload.get('connected') is True
        elif kind == 'health':
            health = payload.get('health', payload)
            self.health_status = health.get('status') if health.get('status') in ('healthy','degraded','stale','disconnected','down','unknown') else None
        elif kind == 'synchronized':
            if self.info is None:
                raise Hold('ACCOUNT_SYNC_INCOMPLETE')
            self.synced = True
            self.last_sync = now
        elif kind in ('positions', 'orders'):
            items = payload.get(kind)
            if not isinstance(items, list) or any(not isinstance(p, dict) or 'id' not in p for p in items):
                raise Hold('INVALID_POSITION_SYNC')
            setattr(self, kind, {str(p['id']): p for p in items})
        elif kind in ('positionUpdated', 'orderUpdated'):
            singular = 'position' if kind == 'positionUpdated' else 'order'
            item = payload.get(singular, {})
            if 'id' not in item:
                raise Hold('INVALID_POSITION_SYNC')
            getattr(self, singular + 's')[str(item['id'])] = item
        elif kind in ('positionRemoved', 'orderCompleted'):
            singular = 'position' if kind == 'positionRemoved' else 'order'
            identity = payload.get(singular + 'Id')
            if identity is None:
                raise Hold('INVALID_POSITION_SYNC')
            getattr(self, singular + 's').pop(str(identity), None)
        elif kind == 'candles':
            for candle in payload.get('candles', []):
                self.bars.candle(candle, now)
        elif kind == 'ticks':
            for tick in payload.get('ticks', []):
                symbol = tick.get('symbol')
                if symbol not in self.cfg.symbols:
                    continue
                when = timestamp(tick.get('time'))
                bid, ask = tick.get('bid'), tick.get('ask')
                # Null bid/ask are documented: last-only ticks aren't actionable bid/ask.
                if not number(bid) or not number(ask):
                    continue
                if not 0 < bid <= ask or when > now + 2:
                    raise Hold('INVALID_TICK')
                old = self.last_tick.get(symbol)
                if old is not None and when <= old:
                    continue
                self.last_tick[symbol] = when
                self.bars.tick(symbol, when, bid)

    def summary(self, now):
        return {'mode': 'READ_ONLY', 'ordersEnabled': False,
                'websocketConnected': self.transport,
                'synchronized': self.synced and self.transport,
                'brokerConnected': self.broker and self.transport,
                'accountVerifiedDemo': self.info is not None and self.synced and self.transport,
                'lastSyncUtc': self.last_sync, 'lastFrameAgeSeconds': None if self.last_frame is None else max(0, now-self.last_frame),
                'healthStatus': self.health_status,
                'positionCount': len(self.positions) if self.synced and self.transport else None,
                'pendingOrderCount': len(self.orders) if self.synced and self.transport else None,
                'symbols': {s: {'tickAgeSeconds': None if s not in self.last_tick else max(0, now-self.last_tick[s]),
                    'liveBidAsk': self.transport and self.synced and self.broker and s in self.last_tick and 0 <= now-self.last_tick[s] <= 2,
                    'closedM1': len(self.bars.history[s, 60]), 'closedM5': len(self.bars.history[s, 300]),
                    'latestClosedM1Utc': max(self.bars.history[s, 60], default=None),
                    'latestClosedM5Utc': max(self.bars.history[s, 300], default=None),
                    'm1Gaps': sum(b-a != 60 for a,b in zip(sorted(self.bars.history[s,60]), sorted(self.bars.history[s,60])[1:])),
                    'tickBuiltM1': len(self.bars.completed[s, 60]), 'tickBuiltM5': len(self.bars.completed[s, 300])} for s in self.cfg.symbols},
                'requestsMade': self.metrics.requests, 'weightedUnitsAttempted': self.metrics.weighted_units_attempted,
                'socketConnectionAttempts': self.metrics.connects, 'reconnectionAttempts': max(0, self.metrics.connects-1),
                'rateLimitResponses': self.metrics.rate_limits, 'lastRateLimitHeaders': self.metrics.rate_headers,
                'framesReceived': self.metrics.frames, 'duplicateFramesIgnored': self.metrics.duplicates,
                'fullResyncs': self.metrics.resyncs, 'lastError': self.metrics.last_error,
                'remainingCredits': None, 'orderLatencyMs': None}


async def initialize(rest, state):
    info = await rest.get('/account-information')
    state.cfg.verify(info)
    names = await rest.get('/symbols')
    if not isinstance(names, list) or any(s not in names for s in state.cfg.symbols):
        raise Hold('EXACT_SYMBOL_UNAVAILABLE')
    specs = {}
    for symbol in state.cfg.symbols:
        spec = await rest.get(f'/symbols/{quote(symbol, safe="")}/specification')
        if not isinstance(spec, dict) or spec.get('symbol') != symbol or any(
                not number(spec.get(k)) or spec[k] <= 0 for k in ('minVolume', 'maxVolume', 'volumeStep')):
            raise Hold('SYMBOL_SPECIFICATION_UNAVAILABLE')
        if spec['minVolume'] > spec['maxVolume']:
            raise Hold('INVALID_SYMBOL_VOLUME')
        specs[symbol] = spec
    return specs  # private in-memory only, no guessed tick value/commission


async def warm_history(rest, state):
    for symbol in state.cfg.symbols:
        for tf in ('1m', '5m'):
            candles = await rest.get(f'/historical-market-data/symbols/{quote(symbol, safe="")}/timeframes/{tf}/candles?limit=300')
            if not isinstance(candles, list):
                raise Hold('INVALID_HISTORY_REPLY')
            for candle in candles:
                if candle.get('symbol') != symbol or candle.get('timeframe') != tf:
                    raise Hold('HISTORY_IDENTITY_MISMATCH')
                state.bars.candle(candle, time.time())


async def observe(cfg, client, connect, *, state=None, budget=None, duration=None):
    """Only GET plus subscribe/ping frames are reachable. No order capability."""
    metrics = state.metrics if state is not None else Metrics()
    state = state or StreamState(cfg, metrics)
    budget = budget or Budget()
    rest = ReadOnlyREST(cfg, client, budget, metrics)
    await initialize(rest, state)
    end = None if duration is None else time.monotonic() + duration
    attempt = 0
    while end is None or time.monotonic() < end:
        try:
            await budget.acquire(5)
            metrics.weighted_units_attempted += 5
            metrics.connects += 1
            async with connect('wss://api.tickwire.io/users/current/accounts/' + cfg.account + '/ws',
                               additional_headers={'auth-token': cfg.key}, max_size=16*1024*1024,
                               max_queue=128, open_timeout=15, ping_interval=20, ping_timeout=20,
                               close_timeout=5, proxy=None) as socket:
                state.transport = True
                await socket.send(json.dumps(state.subscription()))
                synced_this_connection = False
                while end is None or time.monotonic() < end:
                    timeout = 60 if end is None else max(.01, min(60, end-time.monotonic()))
                    try:
                        raw = await asyncio.wait_for(socket.recv(), timeout)
                    except asyncio.TimeoutError:
                        if end is not None and time.monotonic() >= end:
                            return state
                        raise Hold('NO_STREAM_FRAME_FOR_60_SECONDS') from None
                    try:
                        frame = json.loads(raw)
                    except (ValueError, UnicodeError):
                        raise Hold('INVALID_STREAM_JSON') from None
                    state.apply(frame, time.time())
                    if state.synced and not synced_this_connection:
                        # Full sync/reconnect only, never poll history during healthy streaming.
                        await warm_history(rest, state)
                        synced_this_connection = True
                        metrics.last_error = None
                        attempt = 0
        except Hold as exc:
            code = str(exc)
            metrics.last_error = code
            if code not in ('STREAM_SEQUENCE_GAP', 'NO_STREAM_FRAME_FOR_60_SECONDS'):
                raise
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            close_code = getattr(getattr(exc, 'rcvd', None), 'code', None)
            if close_code == 4001:
                raise Hold('CONCURRENT_STREAM_OWNER') from None
            if close_code == 4008:
                state.disconnected(full=True)
                metrics.resyncs += 1
            if close_code == 4029:
                metrics.rate_limits += 1
            response = getattr(exc, 'response', None)
            code = getattr(response, 'status_code', None)
            if code in (401, 403, 404):
                raise Hold('STREAM_AUTH_OR_ACCOUNT_UNAVAILABLE') from None
            if code == 429:
                metrics.rate_limits += 1
                headers = response.headers
                metrics.headers(headers)
                await asyncio.sleep(retry_delay(headers, attempt))
            metrics.last_error = 'STREAM_TRANSPORT_INTERRUPTED'
        finally:
            state.disconnected()
        attempt += 1
        # Same sessionId+lastSeq on ordinary loss; gaps force fresh sync.
        await asyncio.sleep(retry_delay({}, attempt))
    return state


def websocket_connect(url, **kwargs):
    from websockets.asyncio.client import connect

    class NoRedirectConnect(connect):
        def process_redirect(self, exc):
            status = getattr(getattr(exc, 'response', None), 'status_code', None)
            if status in (300, 301, 302, 303, 307, 308):
                return Hold('STREAM_REDIRECT_REFUSED')
            return exc

    return NoRedirectConnect(url, **kwargs)


async def main():
    import httpx
    cfg = Config.load(os.environ)
    seconds = os.environ.get('CB_TICKWIRE_OBSERVE_SECONDS', '600')
    if not seconds.isdigit() or not 30 <= int(seconds) <= 86400:
        raise Hold('OBSERVATION_DURATION_30_TO_86400_SECONDS_REQUIRED')
    state = StreamState(cfg, Metrics())
    # All state is local to this independent read-only process. No old DB access.
    async with httpx.AsyncClient(timeout=20, follow_redirects=False, trust_env=False) as client:
        task = asyncio.create_task(observe(cfg, client, websocket_connect, state=state, duration=int(seconds)))
        try:
            while not task.done():
                print(json.dumps(state.summary(time.time()), allow_nan=False), flush=True)
                await asyncio.wait({task}, timeout=15)
            await task
        finally:
            task.cancel()
            state.disconnected()
            print(json.dumps(state.summary(time.time()), allow_nan=False), flush=True)


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except Hold as exc:
        print(json.dumps({'mode': 'READ_ONLY', 'ordersEnabled': False, 'error': str(exc)}), flush=True)
        raise SystemExit(2)
    except KeyboardInterrupt:
        print('Read-only observer stopped. No order APIs exist in this service.')
    except Exception:
        # Never echo exception/HTTP/WebSocket request repr or provider bodies.
        print('Read-only observer failed. Inspect sanitized status; no order APIs called.')
        raise SystemExit(2)
