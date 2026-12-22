import asyncio
from copy import deepcopy
import json
import unittest
from unittest.mock import patch

import httpx
from observer import Config, Hold, Budget, Metrics, ReadOnlyREST, Bars, StreamState, initialize, observe, retry_delay, timestamp

ENV = {'TICKWIRE_API_KEY': 'tw_ro_TEST_NOT_A_REAL_KEY', 'TICKWIRE_ACCOUNT_ID': 'acc_example',
       'CB_TICKWIRE_EXPECTED_LOGIN': '123', 'CB_TICKWIRE_EXPECTED_SERVER': 'Exness-Demo',
       'CB_TICKWIRE_SYMBOLS': 'XAUUSD,BTCUSD'}
INFO = {'platform': 'mt5', 'type': 'ACCOUNT_TRADE_MODE_DEMO', 'login': 123,
        'server': 'Exness-Demo', 'broker': 'Exness', 'balance': 500, 'equity': 500, 'freeMargin': 500}
ISO = '2026-12-22T12:00:00Z'
NOW = timestamp(ISO)


def frame(kind, seq, **kw):
    return {'type': kind, 'seq': seq, 'time': ISO, **kw}


def candle(symbol='XAUUSD', tf='1m', at=ISO):
    return {'symbol': symbol, 'timeframe': tf, 'time': at, 'open': 10, 'high': 12, 'low': 9, 'close': 11}


class PureTests(unittest.TestCase):
    def setUp(self):
        self.cfg = Config.load(ENV)
        self.m = Metrics()
        self.s = StreamState(self.cfg, self.m)

    def test_no_full_or_agent_or_missing_key(self):
        for key in ('', 'tw_live_anything', 'twag_anything', 'twsk_anything'):
            with self.subTest(key=key), self.assertRaises(Hold):
                Config.load({**ENV, 'TICKWIRE_API_KEY': key})

    def test_config_repr_has_no_credential(self):
        self.assertNotIn(ENV['TICKWIRE_API_KEY'], repr(self.cfg))

    def test_no_arbitrary_host_or_path(self):
        for account in ('../trade', 'https://evil.example', 'acc?auth-token=foo'):
            with self.assertRaises(Hold):
                Config.load({**ENV, 'TICKWIRE_ACCOUNT_ID': account})

    def test_two_distinct_exact_symbols(self):
        for symbols in ('XAUUSD', 'XAUUSD,XAUUSD', 'XAUUSD,EURUSD', 'XAUUSD,BTCUSD,EURUSD'):
            with self.assertRaises(Hold):
                Config.load({**ENV, 'CB_TICKWIRE_SYMBOLS': symbols})
        Config.load({**ENV, 'CB_TICKWIRE_SYMBOLS': 'XAUUSDm,BTCUSDm'})

    def test_verified_identity_required(self):
        self.cfg.verify(INFO)
        for changes in ({'type': None}, {'type': 'ACCOUNT_TRADE_MODE_REAL'}, {'login': 999},
                        {'platform': 'mt4'}, {'server': 'other'}, {'broker': 'other'}, {'equity': float('nan')}):
            with self.subTest(changes=changes), self.assertRaises(Hold):
                self.cfg.verify({**INFO, **changes})

    def test_unlabelled_broker_time_not_utc(self):
        with self.assertRaises(Hold):
            timestamp('2026-12-22 12:00:00')

    def test_weighted_bucket_atomic(self):
        clock = [0.]
        b = Budget(clock=lambda: clock[0])
        self.assertEqual(b.delay(5), 0)
        self.assertEqual(b.tokens, [35, 11])
        self.assertEqual(b.delay(5), 0)
        self.assertEqual(b.delay(5), 0)
        self.assertGreater(b.delay(5), 0)
        # Denial must not partially charge key/account.
        self.assertEqual(b.tokens, [25, 1])
        clock[0] = 1
        self.assertEqual(b.delay(5), 0)

    def test_retry_after_minimum(self):
        self.assertGreaterEqual(retry_delay({'retry-after': '60'}, 1), 60)
        with self.assertRaises(Hold):
            retry_delay({'retry-after': 'invalid'}, 1)

    def test_fixed_rate_headers_only(self):
        self.m.headers({'ratelimit-limit': '100', 'ratelimit-remaining': '50', 'auth-token': 'DO_NOT_PRINT',
                        'retry-after': 'DO_NOT_PRINT'})
        self.assertEqual(self.m.rate_headers, {'ratelimit-limit': '100', 'ratelimit-remaining': '50'})

    def test_subscribe_both_symbols_once(self):
        msg = self.s.subscription()
        self.assertEqual([v['symbol'] for v in msg['marketData']], ['XAUUSD', 'BTCUSD'])
        self.assertNotIn(ENV['TICKWIRE_API_KEY'], json.dumps(msg))

    def test_sync_and_duplicate_frames(self):
        self.s.apply(frame('synchronizationStarted', 1, sessionId='session1'), NOW)
        self.s.apply(frame('accountInformation', 2, accountInformation=INFO), NOW)
        self.s.apply(frame('brokerConnectionStatus', 3, connected=True), NOW)
        self.s.apply(frame('synchronized', 4), NOW)
        self.s.transport = True
        self.s.apply(frame('synchronized', 4), NOW)
        self.assertEqual(self.m.duplicates, 1)
        self.assertTrue(self.s.summary(NOW)['accountVerifiedDemo'])

    def test_gap_forces_full_sync(self):
        self.s.apply(frame('subscribed', 1, sessionId='s'), NOW)
        with self.assertRaisesRegex(Hold, 'SEQUENCE_GAP'):
            self.s.apply(frame('health', 3), NOW)
        self.assertIsNone(self.s.seq)
        self.assertIsNone(self.s.subscription()['sync']['sessionId'])
        self.assertFalse(self.s.synced)

    def test_resume_keeps_session_and_last_seq(self):
        self.s.apply(frame('subscribed', 7, sessionId='session1'), NOW)
        self.s.info = dict(INFO)
        self.s.broker = True
        self.s.disconnected()
        self.assertEqual(self.s.subscription()['sync']['sessionId'], 'session1')
        self.assertEqual(self.s.subscription()['sync']['lastSeq'], 7)
        self.assertFalse(self.s.summary(NOW)['accountVerifiedDemo'])
        self.s.transport = True
        self.s.apply(frame('resumed', 8), NOW)
        self.assertTrue(self.s.summary(NOW)['brokerConnected'])

    def test_full_sync_replaces_positions(self):
        self.s.apply(frame('positions', 1, positions=[{'id': 'old'}]), NOW)
        self.s.apply(frame('positions', 2, positions=[{'id': 'new'}]), NOW)
        self.assertEqual(set(self.s.positions), {'new'})
        self.s.apply(frame('positionRemoved', 3, positionId='new'), NOW)
        self.assertFalse(self.s.positions)

    def test_slow_consumer_invalidates(self):
        with self.assertRaises(Hold):
            self.s.apply(frame('warning', 1, code='slow_consumer'), NOW)
        self.assertEqual(self.m.resyncs, 1)

    def test_subscription_error_not_ignored(self):
        with self.assertRaises(Hold):
            self.s.apply(frame('error', 1, message='SECRET_BODY'), NOW)
        self.assertEqual(self.m.unsupported, 1)

    def test_candles_closed_and_timestamp_aligned(self):
        b = self.s.bars
        b.candle(candle(), NOW)
        self.assertEqual(len(b.history['XAUUSD', 60]), 0)
        b.candle(candle(), NOW+60)
        self.assertEqual(len(b.history['XAUUSD', 60]), 1)
        with self.assertRaises(Hold):
            b.candle(candle(tf='5m', at='2026-12-22T12:01:00Z'), NOW+600)

    def test_candle_replay_not_duplicate_history(self):
        self.s.bars.candle(candle(), NOW+60)
        self.s.bars.candle(candle(), NOW+60)
        self.assertEqual(len(self.s.bars.history['XAUUSD', 60]), 1)

    def test_bad_candle_rejected(self):
        with self.assertRaises(Hold):
            self.s.bars.candle({**candle(), 'low': 11.5}, NOW+60)

    def test_tick_bid_ask_and_age(self):
        tick = {'symbol': 'XAUUSD', 'time': ISO, 'bid': 10., 'ask': 10.2}
        self.s.apply(frame('ticks', 1, ticks=[tick]), NOW)
        self.s.apply(frame('ticks', 2, ticks=[tick]), NOW+1)
        self.assertEqual(self.s.summary(NOW+1)['symbols']['XAUUSD']['tickAgeSeconds'], 1)
        with self.assertRaises(Hold):
            self.s.apply(frame('ticks', 3, ticks=[{**tick, 'bid': 11}]), NOW)

    def test_null_tick_not_fabricated(self):
        self.s.apply(frame('ticks', 1, ticks=[{'symbol': 'XAUUSD', 'time': ISO, 'bid': None, 'ask': None}]), NOW)
        self.assertFalse(self.s.last_tick)

    def test_partial_first_tick_bucket_excluded(self):
        b = self.s.bars
        b.tick('XAUUSD', NOW+30, 10)
        b.tick('XAUUSD', NOW+60, 12)
        self.assertEqual(len(b.completed['XAUUSD', 60]), 0)
        b.tick('XAUUSD', NOW+90, 11)
        b.tick('XAUUSD', NOW+120, 13)
        self.assertEqual(b.completed['XAUUSD', 60][0]['open'], 12)
        self.assertEqual(b.completed['XAUUSD', 60][0]['close'], 11)

    def test_tick_m5_boundary_not_rolling_five_array(self):
        b = self.s.bars
        for t in range(30, 661, 30):
            b.tick('XAUUSD', NOW+t, 10+t/100)
        self.assertEqual(b.completed['XAUUSD', 300][0]['time'], NOW+300)

    def test_disconnect_invalidates_partial_candles(self):
        self.s.bars.tick('XAUUSD', NOW, 10)
        self.s.disconnected()
        self.assertFalse(self.s.bars.ticks)

    def test_no_fake_usage_or_trade_statistics(self):
        summary = self.s.summary(NOW)
        self.assertIsNone(summary['remainingCredits'])
        self.assertIsNone(summary['orderLatencyMs'])
        self.assertFalse(summary['ordersEnabled'])
        self.assertNotIn(ENV['TICKWIRE_API_KEY'], json.dumps(summary))


class NoDelay:
    async def acquire(self, weight):
        pass


class TransportTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.cfg = Config.load(ENV)
        self.metrics = Metrics()

    async def test_rest_never_mutates_and_header_auth(self):
        def route(r):
            self.assertEqual(r.method, 'GET')
            self.assertEqual(r.headers['auth-token'], ENV['TICKWIRE_API_KEY'])
            self.assertNotIn(ENV['TICKWIRE_API_KEY'], str(r.url))
            return httpx.Response(200, json=INFO)
        async with httpx.AsyncClient(transport=httpx.MockTransport(route)) as c:
            rest = ReadOnlyREST(self.cfg, c, NoDelay(), self.metrics)
            await rest.get('/account-information')
            with self.assertRaises(Hold):
                await rest.get('/trade')
        self.assertEqual(self.metrics.requests, 1)

    async def test_auth_failure_stops_without_retry_or_body(self):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(401, json={'error': 'SECRET_BODY'}))) as c:
            with self.assertRaises(Hold) as error:
                await ReadOnlyREST(self.cfg, c, NoDelay(), self.metrics).get('/account-information')
        self.assertNotIn('SECRET_BODY', str(error.exception))
        self.assertEqual(self.metrics.requests, 1)

    async def test_redirect_not_followed(self):
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(302, headers={'location': 'https://other.invalid'}))) as c:
            with self.assertRaises(Hold):
                await ReadOnlyREST(self.cfg, c, NoDelay(), self.metrics).get('/symbols')
        self.assertEqual(self.metrics.requests, 1)

    async def test_history_weight_and_429_retry_after(self):
        count = 0
        def route(r):
            nonlocal count
            count += 1
            return httpx.Response(429, headers={'retry-after': '2'}) if count == 1 else httpx.Response(200, json=[])
        waits = []
        async def sleep(n): waits.append(n)
        async with httpx.AsyncClient(transport=httpx.MockTransport(route)) as c:
            with patch('observer.asyncio.sleep', sleep):
                await ReadOnlyREST(self.cfg, c, NoDelay(), self.metrics).get('/historical-market-data/symbols/XAUUSD/timeframes/1m/candles?limit=300')
        self.assertEqual(self.metrics.weighted_units_attempted, 10)
        self.assertEqual(self.metrics.rate_limits, 1)
        self.assertGreaterEqual(waits[0], 2)

    async def test_unavailable_symbol_fails_before_stream(self):
        def route(r):
            return httpx.Response(200, json=['XAUUSD'] if r.url.path.endswith('/symbols') else INFO)
        async with httpx.AsyncClient(transport=httpx.MockTransport(route)) as c:
            with self.assertRaisesRegex(Hold, 'SYMBOL_UNAVAILABLE'):
                await initialize(ReadOnlyREST(self.cfg, c, NoDelay(), self.metrics), StreamState(self.cfg, self.metrics))

    async def test_mock_end_to_end_sync_warmup_ticks_no_order_route(self):
        requests, sent, connection = [], [], []
        now = '2026-12-22T12:00:00Z'
        frames = [frame('synchronizationStarted', 1, sessionId='s'), frame('accountInformation', 2, accountInformation=INFO),
                  frame('brokerConnectionStatus', 3, connected=True), frame('positions', 4, positions=[]),
                  frame('orders', 5, orders=[]), frame('synchronized', 6),
                  frame('ticks', 7, ticks=[{'symbol': s, 'time': now, 'bid': 10, 'ask': 10.1} for s in self.cfg.symbols])]
        state = StreamState(self.cfg, self.metrics)
        def route(r):
            requests.append(str(r.url))
            if r.url.path.endswith('/account-information'): value = INFO
            elif r.url.path.endswith('/symbols'): value = list(self.cfg.symbols)
            elif r.url.path.endswith('/specification'):
                value = {'symbol': r.url.path.split('/')[-2], 'minVolume': .01, 'maxVolume': 100, 'volumeStep': .01}
            else:
                symbol, tf = r.url.path.split('/symbols/')[1].split('/timeframes/')
                value = [candle(symbol=symbol, tf=tf.split('/')[0])]
            return httpx.Response(200, json=value)
        class Socket:
            async def send(self, msg): sent.append(json.loads(msg))
            async def recv(self):
                if frames: return json.dumps(frames.pop(0))
                # Finish test via cancellation without simulating provider trade.
                raise asyncio.CancelledError()
        class Context:
            async def __aenter__(self): return Socket()
            async def __aexit__(self, *args): pass
        def connect(url, **kw):
            self.assertNotIn('auth-token=', url)
            self.assertEqual(kw['additional_headers']['auth-token'], self.cfg.key)
            connection.append(url)
            return Context()
        async with httpx.AsyncClient(transport=httpx.MockTransport(route)) as c:
            with self.assertRaises(asyncio.CancelledError):
                await observe(self.cfg, c, connect, state=state, budget=NoDelay())
        self.assertEqual(len(connection), 1)
        self.assertEqual(len(sent), 1)
        self.assertEqual(self.metrics.requests, 8)  # 4 static + 4 history, no tick polling
        self.assertEqual(self.metrics.weighted_units_attempted, 29)  # plus socket5
        self.assertEqual(len(state.last_tick), 2)
        self.assertFalse(state.transport)
        self.assertTrue(all('/trade' not in r for r in requests))

class AdditionalIntegrityTests(unittest.TestCase):
    def test_resume_cannot_invent_account_state(self):
        s = StreamState(Config.load(ENV), Metrics())
        with self.assertRaisesRegex(Hold, 'RESUME_WITHOUT_ACCOUNT_STATE'):
            s.apply(frame('resumed', 1), NOW)

    def test_stale_tick_is_not_live(self):
        s = StreamState(Config.load(ENV), Metrics())
        s.last_tick['XAUUSD'] = NOW
        self.assertFalse(s.summary(NOW+3)['symbols']['XAUUSD']['liveBidAsk'])

    def test_missing_minutes_not_synthesized(self):
        s = StreamState(Config.load(ENV), Metrics())
        s.bars.candle(candle(), NOW+600)
        s.bars.candle(candle(at='2026-12-22T12:02:00Z'), NOW+600)
        self.assertEqual(s.summary(NOW+600)['symbols']['XAUUSD']['m1Gaps'], 1)
        self.assertEqual(len(s.bars.history['XAUUSD',60]), 2)

    def test_source_contains_no_mutation_or_terminal_entrypoint(self):
        import ast
        from pathlib import Path
        tree = ast.parse(Path(__file__).with_name('observer.py').read_text())
        attrs = {n.attr for n in ast.walk(tree) if isinstance(n, ast.Attribute)}
        self.assertFalse({'post', 'put', 'patch', 'delete', 'order_send', 'submit', 'market_order'} & attrs)

class RealLocalSocketTests(unittest.IsolatedAsyncioTestCase):
    async def test_native_socket_header_subscription_and_bounded_stop(self):
        # Actual websockets15 handshake/framing on loopback, NOT Tickwire access.
        from websockets.asyncio.server import serve
        from observer import websocket_connect
        received = []
        async def handler(socket):
            self.assertEqual(socket.request.headers['auth-token'], ENV['TICKWIRE_API_KEY'])
            self.assertNotIn('auth-token=', socket.request.path)
            received.append(json.loads(await socket.recv()))
            for f in (frame('synchronizationStarted', 1, sessionId='native'),
                      frame('accountInformation', 2, accountInformation=INFO),
                      frame('brokerConnectionStatus', 3, connected=True), frame('synchronized', 4)):
                await socket.send(json.dumps(f))
            await socket.wait_closed()
        state = StreamState(Config.load(ENV), Metrics())
        def route(r):
            if r.url.path.endswith('/account-information'): value = INFO
            elif r.url.path.endswith('/symbols'): value = ['XAUUSD', 'BTCUSD']
            elif r.url.path.endswith('/specification'): value = {'symbol': r.url.path.split('/')[-2], 'minVolume': .01, 'maxVolume': 100, 'volumeStep': .01}
            else: value = []
            return httpx.Response(200, json=value)
        async with serve(handler, '127.0.0.1', 0) as server:
            port = server.sockets[0].getsockname()[1]
            def local_connect(official_url, **kw):
                self.assertTrue(official_url.startswith('wss://api.tickwire.io/'))
                return websocket_connect(f'ws://127.0.0.1:{port}/test', **kw)
            async with httpx.AsyncClient(transport=httpx.MockTransport(route)) as client:
                await observe(state.cfg, client, local_connect, state=state, budget=NoDelay(), duration=.3)
        self.assertEqual(len(received), 1)
        self.assertEqual(len(received[0]['marketData']), 2)
        self.assertIsNotNone(state.last_sync)
        self.assertEqual(state.metrics.connects, 1)
        self.assertFalse(state.transport)

    async def test_redirect_rejected_before_key_forwarding(self):
        from websockets.asyncio.server import serve
        from observer import websocket_connect
        async def handler(socket):
            raise AssertionError('redirect must fail upgrade')
        def redirect(connection, request):
            response = connection.respond(302, 'redirect')
            response.headers['Location'] = 'ws://127.0.0.1:1/NEVER_CONTACT'
            return response
        async with serve(handler, '127.0.0.1', 0, process_request=redirect) as server:
            port = server.sockets[0].getsockname()[1]
            with self.assertRaisesRegex(Hold, 'STREAM_REDIRECT_REFUSED'):
                async with websocket_connect(f'ws://127.0.0.1:{port}/test', additional_headers={'auth-token': 'TEST_ONLY'}, proxy=None):
                    self.fail('unexpected connection')


class PrivacyTests(unittest.TestCase):
    def test_health_body_not_copied_to_output(self):
        s = StreamState(Config.load(ENV), Metrics())
        s.apply(frame('health', 1, health={'status': 'PRIVATE_BODY', 'message': 'PRIVATE_BODY'}), NOW)
        self.assertNotIn('PRIVATE_BODY', json.dumps(s.summary(NOW)))

    def test_fresh_tick_after_disconnect_not_labelled_live(self):
        s = StreamState(Config.load(ENV), Metrics())
        s.last_tick['XAUUSD'] = NOW
        s.disconnected()
        self.assertFalse(s.summary(NOW)['symbols']['XAUUSD']['liveBidAsk'])


if __name__ == '__main__':
    unittest.main()
