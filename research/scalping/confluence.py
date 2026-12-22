"""Deterministic 6-family price-action confluence engine derived from the 31 uploaded strategy sources.

Pure Python, zero external dependencies, zero AI API calls, zero EMA fallback,
and zero broker/terminal imports. Operates strictly on closed M5 and M1 bid bars
with no lookahead. Compatible with research.scalping.engine.simulate and
research.scalping.study.run_study.

Research prototype only: not yet empirically qualified for demo or live trading.
"""
from dataclasses import dataclass
from typing import Sequence
from .data import Bar, Tick
from .engine import Signal


@dataclass(frozen=True)
class FamilyVote:
    family_id: str
    direction: str  # 'BUY' | 'SELL' | 'NEUTRAL'
    reason: str
    invalidation_price: float | None = None
    target_price: float | None = None


@dataclass(frozen=True)
class ConfluenceConfig:
    min_agreeing_families: int = 3
    max_opposing_families: int = 0
    require_m5_bias: bool = True
    min_rr: float = 1.5
    max_cost_to_target_ratio: float = 0.20
    usd_per_price_per_lot: float = 100.0
    commission_round_trip_per_lot: float = 7.0
    utc_hour_start: int | None = 7
    utc_hour_end: int | None = 20
    strategy_id: str = "pdf-6family-confluence-v1"


@dataclass(frozen=True)
class ConfluenceEvaluation:
    action: str  # 'BUY' | 'SELL' | 'WAIT'
    m5_bias: str
    buy_votes: int
    sell_votes: int
    votes: tuple[FamilyVote, ...]
    stop_distance: float | None
    target_distance: float | None
    reason: str


def _atr(bars: Sequence[Bar], period: int = 14) -> float:
    if len(bars) < 2:
        return 0.0
    window = bars[-(period + 1):]
    trs = []
    for i in range(1, len(window)):
        cur, prev = window[i], window[i - 1]
        tr = max(cur.high - cur.low, abs(cur.high - prev.close), abs(cur.low - prev.close))
        trs.append(tr)
    return sum(trs) / len(trs) if trs else 0.0


def _fractals(bars: Sequence[Bar]) -> tuple[list[tuple[int, float]], list[tuple[int, float]]]:
    """3-bar fractal highs and lows (Market Structure RefinedFX p.10)."""
    highs: list[tuple[int, float]] = []
    lows: list[tuple[int, float]] = []
    for i in range(1, len(bars) - 1):
        if bars[i].high > bars[i - 1].high and bars[i].high > bars[i + 1].high:
            highs.append((i, bars[i].high))
        if bars[i].low < bars[i - 1].low and bars[i].low < bars[i + 1].low:
            lows.append((i, bars[i].low))
    return highs, lows


def _m5_structure_bias(m5: Sequence[Bar]) -> tuple[str, float | None, float | None]:
    """Higher-timeframe bias + active dealing range (low, high) from closed M5 bars."""
    if len(m5) < 8:
        return "NEUTRAL", None, None
    window = m5[-40:]
    highs, lows = _fractals(window)
    if not highs or not lows:
        return "NEUTRAL", None, None
    last_close = window[-1].close
    recent_high = highs[-1][1]
    recent_low = lows[-1][1]
    range_low = min(b.low for b in window[-12:])
    range_high = max(b.high for b in window[-12:])

    # Candle-body close BOS (Market Structure RefinedFX p.7; WWA p.2)
    if last_close > recent_high:
        return "BUY", range_low, range_high
    if last_close < recent_low:
        return "SELL", range_low, range_high

    if len(highs) >= 2 and len(lows) >= 2:
        hh = highs[-1][1] > highs[-2][1]
        hl = lows[-1][1] > lows[-2][1]
        lh = highs[-1][1] < highs[-2][1]
        ll = lows[-1][1] < lows[-2][1]
        if hh and hl:
            return "BUY", range_low, range_high
        if lh and ll:
            return "SELL", range_low, range_high
    return "NEUTRAL", range_low, range_high


def vote_market_structure(m1: Sequence[Bar], m5: Sequence[Bar]) -> FamilyVote:
    """Family 1: Market Structure & BOS/CHoCH (body-close break of 3-bar fractal)."""
    if len(m1) < 12:
        return FamilyVote("market_structure", "NEUTRAL", "insufficient_m1_bars")
    window = m1[-30:]
    highs, lows = _fractals(window[:-1])
    if not highs or not lows:
        return FamilyVote("market_structure", "NEUTRAL", "no_fractals")
    cur = window[-1]
    last_high = highs[-1][1]
    last_low = lows[-1][1]
    # Body close beyond prior fractal swing (wick alone is NOT a break)
    if cur.close > last_high and cur.close > cur.open:
        return FamilyVote("market_structure", "BUY", "m1_body_bos_bullish", invalidation_price=last_low)
    if cur.close < last_low and cur.close < cur.open:
        return FamilyVote("market_structure", "SELL", "m1_body_bos_bearish", invalidation_price=last_high)
    # Continuation structure: HH+HL or LH+LL with directional close
    if len(highs) >= 2 and len(lows) >= 2:
        if highs[-1][1] > highs[-2][1] and lows[-1][1] > lows[-2][1] and cur.close > cur.open:
            return FamilyVote("market_structure", "BUY", "m1_hh_hl_continuation", invalidation_price=lows[-1][1])
        if highs[-1][1] < highs[-2][1] and lows[-1][1] < lows[-2][1] and cur.close < cur.open:
            return FamilyVote("market_structure", "SELL", "m1_lh_ll_continuation", invalidation_price=highs[-1][1])
    return FamilyVote("market_structure", "NEUTRAL", "no_structure_signal")


def vote_liquidity_sweep(m1: Sequence[Bar]) -> FamilyVote:
    """Family 2: Liquidity Sweep & Stop-Run Reversal (wick raid + body close back inside)."""
    if len(m1) < 12:
        return FamilyVote("liquidity_sweep", "NEUTRAL", "insufficient_m1_bars")
    window = m1[-25:]
    highs, lows = _fractals(window[:-2])
    if not highs or not lows:
        return FamilyVote("liquidity_sweep", "NEUTRAL", "no_liquidity_pools")
    prev_bar, cur = window[-2], window[-1]
    ref_low = lows[-1][1]
    ref_high = highs[-1][1]

    # Stop-hunt below prior fractal low without body close below, followed by bullish close
    swept_low = min(prev_bar.low, cur.low) < ref_low
    body_inside_low = min(cur.open, cur.close) >= ref_low or cur.close > ref_low
    if swept_low and body_inside_low and cur.close > cur.open:
        return FamilyVote(
            "liquidity_sweep",
            "BUY",
            "ssl_sweep_and_reclaim",
            invalidation_price=min(prev_bar.low, cur.low),
            target_price=ref_high,
        )

    # Stop-hunt above prior fractal high without body close above, followed by bearish close
    swept_high = max(prev_bar.high, cur.high) > ref_high
    body_inside_high = max(cur.open, cur.close) <= ref_high or cur.close < ref_high
    if swept_high and body_inside_high and cur.close < cur.open:
        return FamilyVote(
            "liquidity_sweep",
            "SELL",
            "bsl_sweep_and_reclaim",
            invalidation_price=max(prev_bar.high, cur.high),
            target_price=ref_low,
        )
    return FamilyVote("liquidity_sweep", "NEUTRAL", "no_liquidity_sweep")


def vote_order_block_sd(m1: Sequence[Bar]) -> FamilyVote:
    """Family 3: Order Block, FVG & Supply/Demand zone tap + directional confirmation close."""
    if len(m1) < 15:
        return FamilyVote("order_block_sd", "NEUTRAL", "insufficient_m1_bars")
    atr = _atr(m1, 14)
    if atr <= 0:
        return FamilyVote("order_block_sd", "NEUTRAL", "zero_atr")
    window = m1[-20:]
    cur = window[-1]

    # Scan recent impulsive displacements for an unmitigated OB or 3-bar FVG
    for i in range(len(window) - 4, 1, -1):
        ob = window[i - 1]
        imp1, imp2 = window[i], window[i + 1]
        # Bullish OB / Demand: down candle followed by impulsive up move (>= 1.2 ATR) or bullish FVG
        bull_imp = (imp1.close - imp1.open) >= 0.8 * atr or (imp2.low > ob.high)
        if ob.close < ob.open and bull_imp:
            zone_low, zone_high = ob.low, ob.high
            # Valid if current bar tapped the zone, did NOT close below it, and closed bullish
            if cur.low <= zone_high and cur.close > zone_low and cur.close > cur.open:
                return FamilyVote("order_block_sd", "BUY", "bullish_ob_fvg_tap_close", invalidation_price=zone_low)

        # Bearish OB / Supply: up candle followed by impulsive down move or bearish FVG
        bear_imp = (imp1.open - imp1.close) >= 0.8 * atr or (imp2.high < ob.low)
        if ob.close > ob.open and bear_imp:
            zone_low, zone_high = ob.low, ob.high
            if cur.high >= zone_low and cur.close < zone_high and cur.close < cur.open:
                return FamilyVote("order_block_sd", "SELL", "bearish_ob_fvg_tap_close", invalidation_price=zone_high)

    return FamilyVote("order_block_sd", "NEUTRAL", "no_ob_sd_tap")


def vote_break_retest_crt(m1: Sequence[Bar], m5: Sequence[Bar]) -> FamilyVote:
    """Family 4: Break & Retest + Candle Range Trading (CRT)."""
    if len(m1) < 12 or len(m5) < 3:
        return FamilyVote("break_retest_crt", "NEUTRAL", "insufficient_bars")
    cur = m1[-1]
    prev_m5 = m5[-2]
    # CRT: M1 sweeps previous M5 low and closes back inside M5 range (Carles Cluti p.14-16)
    if min(m1[-2].low, cur.low) < prev_m5.low and cur.close > prev_m5.low and cur.close > cur.open:
        return FamilyVote("break_retest_crt", "BUY", "m5_crt_low_sweep_reentry", invalidation_price=min(m1[-2].low, cur.low), target_price=prev_m5.high)
    if max(m1[-2].high, cur.high) > prev_m5.high and cur.close < prev_m5.high and cur.close < cur.open:
        return FamilyVote("break_retest_crt", "SELL", "m5_crt_high_sweep_reentry", invalidation_price=max(m1[-2].high, cur.high), target_price=prev_m5.low)

    # Break & Retest: prior M1 resistance broken earlier, now retested from above with bullish close
    atr = _atr(m1, 14)
    if atr <= 0:
        return FamilyVote("break_retest_crt", "NEUTRAL", "zero_atr")
    prior_res = max(b.high for b in m1[-12:-4])
    prior_sup = min(b.low for b in m1[-12:-4])
    broke_up = any(b.close > prior_res for b in m1[-4:-1])
    broke_dn = any(b.close < prior_sup for b in m1[-4:-1])
    tol = 0.25 * atr
    if broke_up and cur.low <= prior_res + tol and cur.close > prior_res and cur.close > cur.open:
        return FamilyVote("break_retest_crt", "BUY", "break_and_retest_support", invalidation_price=cur.low)
    if broke_dn and cur.high >= prior_sup - tol and cur.close < prior_sup and cur.close < cur.open:
        return FamilyVote("break_retest_crt", "SELL", "break_and_retest_resistance", invalidation_price=cur.high)
    return FamilyVote("break_retest_crt", "NEUTRAL", "no_break_retest_or_crt")


def vote_failure_wave_momentum(m1: Sequence[Bar]) -> FamilyVote:
    """Family 5: 2+ Bar Failure Wave & Impulsive/Corrective Momentum (Rajan Dhall p.9; Momentum p.2)."""
    if len(m1) < 10:
        return FamilyVote("failure_wave_momentum", "NEUTRAL", "insufficient_m1_bars")
    cur = m1[-1]
    # Count consecutive pullback bars immediately before cur (must be >= 2; single-bar pullback rejected)
    pb_bear = 0
    for b in reversed(m1[-6:-1]):
        if b.close <= b.open:
            pb_bear += 1
        else:
            break
    if pb_bear >= 2 and cur.close > cur.open and cur.close > m1[-2].high:
        # Check preceding impulse before the pullback was bullish and faster/stronger
        imp_slice = m1[-(pb_bear + 4):-(pb_bear + 1)]
        if imp_slice and (imp_slice[-1].close - imp_slice[0].open) > 0:
            pb_low = min(b.low for b in m1[-(pb_bear + 1):])
            return FamilyVote("failure_wave_momentum", "BUY", "bullish_failure_wave_2bar_pullback", invalidation_price=pb_low)

    pb_bull = 0
    for b in reversed(m1[-6:-1]):
        if b.close >= b.open:
            pb_bull += 1
        else:
            break
    if pb_bull >= 2 and cur.close < cur.open and cur.close < m1[-2].low:
        imp_slice = m1[-(pb_bull + 4):-(pb_bull + 1)]
        if imp_slice and (imp_slice[0].open - imp_slice[-1].close) > 0:
            pb_high = max(b.high for b in m1[-(pb_bull + 1):])
            return FamilyVote("failure_wave_momentum", "SELL", "bearish_failure_wave_2bar_pullback", invalidation_price=pb_high)

    return FamilyVote("failure_wave_momentum", "NEUTRAL", "no_failure_wave")


def vote_measured_move_ote(m1: Sequence[Bar], m5: Sequence[Bar]) -> FamilyVote:
    """Family 6: OTE 50%-79% Discount/Premium Retracement & Measured Move (Mayne p.3; ICT Snipers p.11)."""
    if len(m1) < 5 or len(m5) < 8:
        return FamilyVote("measured_move_ote", "NEUTRAL", "insufficient_bars")
    bias, range_low, range_high = _m5_structure_bias(m5)
    if bias == "NEUTRAL" or range_low is None or range_high is None or range_high <= range_low:
        return FamilyVote("measured_move_ote", "NEUTRAL", "no_m5_range")
    span = range_high - range_low
    cur = m1[-1]
    # Position in M5 dealing range: 0.0 = low, 1.0 = high
    pos = (cur.close - range_low) / span
    # Bullish OTE / Discount: price in lower 50% (ideally 21%-50% from bottom = 50%-79% retracement)
    if bias == "BUY" and 0.15 <= pos <= 0.50 and cur.close > cur.open:
        return FamilyVote("measured_move_ote", "BUY", "m5_discount_ote_retrace", invalidation_price=range_low, target_price=range_high)
    # Bearish OTE / Premium: price in upper 50% (50%-85% from bottom = 50%-79% retracement)
    if bias == "SELL" and 0.50 <= pos <= 0.85 and cur.close < cur.open:
        return FamilyVote("measured_move_ote", "SELL", "m5_premium_ote_retrace", invalidation_price=range_high, target_price=range_low)
    return FamilyVote("measured_move_ote", "NEUTRAL", "outside_ote_zone")


def evaluate_confluence(
    m1: Sequence[Bar],
    m5: Sequence[Bar],
    config: ConfluenceConfig | None = None,
) -> ConfluenceEvaluation:
    """Evaluate all 6 independent strategy families on closed M1 and M5 bars."""
    cfg = config or ConfluenceConfig()
    m5_bias, _, _ = _m5_structure_bias(m5)
    votes = (
        vote_market_structure(m1, m5),
        vote_liquidity_sweep(m1),
        vote_order_block_sd(m1),
        vote_break_retest_crt(m1, m5),
        vote_failure_wave_momentum(m1),
        vote_measured_move_ote(m1, m5),
    )
    buy_votes = sum(1 for v in votes if v.direction == "BUY")
    sell_votes = sum(1 for v in votes if v.direction == "SELL")

    side = "WAIT"
    reason = "below_majority_confluence"
    if buy_votes >= cfg.min_agreeing_families and sell_votes <= cfg.max_opposing_families:
        if not cfg.require_m5_bias or m5_bias == "BUY":
            side = "BUY"
            reason = f"buy_confluence_{buy_votes}_of_6"
        else:
            reason = f"m5_bias_conflict_{m5_bias}"
    elif sell_votes >= cfg.min_agreeing_families and buy_votes <= cfg.max_opposing_families:
        if not cfg.require_m5_bias or m5_bias == "SELL":
            side = "SELL"
            reason = f"sell_confluence_{sell_votes}_of_6"
        else:
            reason = f"m5_bias_conflict_{m5_bias}"

    if side == "WAIT" or not m1:
        return ConfluenceEvaluation("WAIT", m5_bias, buy_votes, sell_votes, votes, None, None, reason)

    atr = _atr(m1, 14)
    if atr <= 0:
        return ConfluenceEvaluation("WAIT", m5_bias, buy_votes, sell_votes, votes, None, None, "zero_atr")

    ref_price = m1[-1].close
    inv_prices = [v.invalidation_price for v in votes if v.direction == side and v.invalidation_price is not None]
    if side == "BUY" and inv_prices:
        raw_stop = ref_price - min(inv_prices) + 0.15 * atr
    elif side == "SELL" and inv_prices:
        raw_stop = max(inv_prices) - ref_price + 0.15 * atr
    else:
        raw_stop = 1.5 * atr

    # Bound structural stop to sensible ATR envelope (0.75x to 3.0x ATR)
    stop_dist = min(max(raw_stop, 0.75 * atr), 3.0 * atr)
    target_dist = max(stop_dist * cfg.min_rr, 1.5 * atr)

    return ConfluenceEvaluation(
        action=side,
        m5_bias=m5_bias,
        buy_votes=buy_votes,
        sell_votes=sell_votes,
        votes=votes,
        stop_distance=stop_dist,
        target_distance=target_dist,
        reason=reason,
    )


class MultiFamilyConfluenceStrategy:
    """Stateful streaming callback for research.scalping.engine.simulate (zero lookahead)."""

    def __init__(self, config: ConfluenceConfig | None = None):
        self.config = config or ConfluenceConfig()
        self.last_m1_bar_ms: int | None = None
        self.evaluations = 0
        self.signals_emitted = 0
        self.cost_rejections = 0

    def __call__(self, tick: Tick, m1: Sequence[Bar], m5: Sequence[Bar]) -> Signal | None:
        if not m1 or not m5 or m1[-1].time_ms == self.last_m1_bar_ms:
            return None
        self.last_m1_bar_ms = m1[-1].time_ms

        if self.config.utc_hour_start is not None and self.config.utc_hour_end is not None:
            hour = (tick.time_ms // 3600000) % 24
            if not (self.config.utc_hour_start <= hour < self.config.utc_hour_end):
                return None

        self.evaluations += 1
        ev = evaluate_confluence(m1, m5, self.config)
        if ev.action == "WAIT" or ev.stop_distance is None or ev.target_distance is None:
            return None

        # Cost-to-target guard (spread + round-trip commission must stay <= configured share of TP)
        cost_usd = (tick.ask - tick.bid) * self.config.usd_per_price_per_lot + self.config.commission_round_trip_per_lot
        target_usd = ev.target_distance * self.config.usd_per_price_per_lot
        if target_usd <= 0 or cost_usd > target_usd * self.config.max_cost_to_target_ratio:
            self.cost_rejections += 1
            return None

        self.signals_emitted += 1
        return Signal(
            side=ev.action,
            stop_distance=ev.stop_distance,
            target_distance=ev.target_distance,
            strategy_id=self.config.strategy_id,
        )
