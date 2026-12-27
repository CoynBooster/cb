"""Research-only M1 IFVG/tick-entry candidate; never imported by the trading worker."""
from dataclasses import dataclass
import math
from typing import Sequence

from .data import Bar, Tick
from .engine import Signal


@dataclass(frozen=True)
class IfvgConfig:
    min_m1_bars: int = 24
    min_m5_bars: int = 43
    sweep_lookback: int = 10
    inversion_max_age_bars: int = 12
    min_gap_atr_ratio: float = 0.02
    max_gap_atr_ratio: float = 0.50
    retest_tolerance_atr_ratio: float = 0.05
    max_spread_to_stop: float = 0.12
    stop_atr_buffer: float = 0.10
    reward_risk: float = 1.5
    trigger_tick_size: float | None = None
    minimum_stop_distance: float | None = None
    strategy_id: str = "research-m1-ifvg-sweep-tick-v1"


@dataclass(frozen=True)
class IfvgEvaluation:
    side: str
    reason: str
    stop_distance: float
    target_distance: float
    gap_low: float
    gap_high: float
    sweep_extreme: float
    m5_bias: str
    setup_id: str


def _valid_bars(
    bars: Sequence[Bar],
    minimum: int,
    interval_ms: int,
    *,
    contiguous_window: int = 12,
) -> bool:
    if len(bars) < minimum:
        return False
    previous_time = -1
    contiguous_from = max(1, len(bars) - contiguous_window + 1)
    for index, bar in enumerate(bars):
        values = (bar.open, bar.high, bar.low, bar.close)
        if (
            not all(math.isfinite(value) for value in values)
            or bar.time_ms <= previous_time
            or (
                index >= contiguous_from
                and previous_time >= 0
                and bar.time_ms - previous_time != interval_ms
            )
            or bar.low <= 0
            or bar.high < max(bar.open, bar.close, bar.low)
            or bar.low > min(bar.open, bar.close, bar.high)
        ):
            return False
        previous_time = bar.time_ms
    return all(bar.contiguous for bar in bars[-contiguous_window:])


def _ema(values: Sequence[float], period: int) -> float:
    if not values:
        return 0.0
    alpha = 2 / (period + 1)
    value = values[0]
    for item in values[1:]:
        value = item * alpha + value * (1 - alpha)
    return value


def _m5_bias(m5: Sequence[Bar]) -> str:
    if len(m5) < 43:
        return "NEUTRAL"
    closes = [bar.close for bar in m5]
    current = _ema(closes[-40:], 21)
    earlier = _ema(closes[-43:-3], 21)
    if closes[-1] > current and current > earlier:
        return "BUY"
    if closes[-1] < current and current < earlier:
        return "SELL"
    return "NEUTRAL"


def _find_latest_ifvg(
    m1: Sequence[Bar],
    side: str,
    config: IfvgConfig,
    atr: float,
) -> tuple[int, int, float, float] | None:
    """Return (source index, inversion index, lower boundary, upper boundary)."""
    current_index = len(m1) - 1
    start = max(0, current_index - config.inversion_max_age_bars - 4)
    candidates: list[tuple[int, int, float, float]] = []

    for first_index in range(start, current_index - 2):
        first, third = m1[first_index], m1[first_index + 2]
        if side == "BUY" and third.high < first.low:
            gap_low, gap_high = third.high, first.low  # bearish FVG inverted upward
        elif side == "SELL" and third.low > first.high:
            gap_low, gap_high = first.high, third.low  # bullish FVG inverted downward
        else:
            continue
        gap_atr_ratio = (gap_high - gap_low) / atr if atr > 0 else 0
        if not config.min_gap_atr_ratio <= gap_atr_ratio <= config.max_gap_atr_ratio:
            continue

        inversion_index = None
        for index in range(first_index + 3, current_index):
            bar = m1[index]
            if side == "BUY" and bar.close > gap_high:
                inversion_index = index
                break
            if side == "SELL" and bar.close < gap_low:
                inversion_index = index
                break
        if inversion_index is not None and current_index - inversion_index <= config.inversion_max_age_bars:
            intervening = m1[inversion_index + 1:current_index]
            if side == "BUY" and any(bar.close <= gap_low for bar in intervening):
                continue
            if side == "SELL" and any(bar.close >= gap_high for bar in intervening):
                continue
            candidates.append((inversion_index, first_index, gap_low, gap_high))

    if not candidates:
        return None
    inversion_index, source_index, gap_low, gap_high = max(candidates)
    retest = m1[-1]
    tolerance = config.retest_tolerance_atr_ratio * atr
    if side == "BUY":
        rejected = (
            gap_low - tolerance <= retest.low <= gap_high
            and retest.close > gap_high
            and retest.close > retest.open
        )
    else:
        rejected = (
            gap_low <= retest.high <= gap_high + tolerance
            and retest.close < gap_low
            and retest.close < retest.open
        )
    return (source_index, inversion_index, gap_low, gap_high) if rejected else None


def _recent_liquidity_sweep(
    m1: Sequence[Bar],
    side: str,
    inversion_index: int,
    lookback: int,
) -> float | None:
    last_index = len(m1) - 1
    for index in range(last_index, max(inversion_index + 1, last_index - 2) - 1, -1):
        start = index - lookback
        if start < 0:
            continue
        pool = m1[start:index]
        bar = m1[index]
        if len(pool) < lookback:
            continue
        if side == "BUY":
            level = min(item.low for item in pool)
            if bar.low < level and bar.close > level and bar.close > bar.open:
                return bar.low
        else:
            level = max(item.high for item in pool)
            if bar.high > level and bar.close < level and bar.close < bar.open:
                return bar.high
    return None


def evaluate_ifvg_candidate(
    tick: Tick,
    m1: Sequence[Bar],
    m5: Sequence[Bar],
    config: IfvgConfig | None = None,
) -> IfvgEvaluation | None:
    """Evaluate only complete, recent bars; any unknown, stale, or conflicting data waits."""
    cfg = config or IfvgConfig()
    if (
        not _valid_bars(m1, cfg.min_m1_bars, 60_000, contiguous_window=15)
        or not _valid_bars(m5, cfg.min_m5_bars, 300_000)
    ):
        return None
    if (
        cfg.trigger_tick_size is None
        or not math.isfinite(cfg.trigger_tick_size)
        or cfg.trigger_tick_size <= 0
        or cfg.minimum_stop_distance is None
        or not math.isfinite(cfg.minimum_stop_distance)
        or cfg.minimum_stop_distance < 0
        or not 0 < cfg.min_gap_atr_ratio <= cfg.max_gap_atr_ratio
        or not 0 <= cfg.retest_tolerance_atr_ratio <= 1
        or tick.ask < tick.bid
        or tick.bid <= 0
        or tick.time_ms < m1[-1].time_ms + 60_000
    ):
        return None
    if tick.time_ms - m1[-1].time_ms > 120_000 or tick.time_ms - m5[-1].time_ms > 600_000:
        return None

    bias = _m5_bias(m5)
    if bias not in ("BUY", "SELL"):
        return None
    atr_window = m1[-15:]
    true_ranges = [
        max(
            bar.high - bar.low,
            abs(bar.high - atr_window[index - 1].close),
            abs(bar.low - atr_window[index - 1].close),
        )
        for index, bar in enumerate(atr_window)
        if index > 0
    ]
    atr = sum(true_ranges) / len(true_ranges) if true_ranges else 0.0
    if not math.isfinite(atr) or atr <= 0:
        return None
    structure = _find_latest_ifvg(m1, bias, cfg, atr)
    if structure is None:
        return None
    source_index, inversion_index, gap_low, gap_high = structure
    sweep_extreme = _recent_liquidity_sweep(m1, bias, inversion_index, cfg.sweep_lookback)
    if sweep_extreme is None:
        return None

    last = m1[-1]
    if bias == "BUY" and tick.bid < last.close + cfg.trigger_tick_size:
        return None
    if bias == "SELL" and tick.bid > last.close - cfg.trigger_tick_size:
        return None
    entry_price = tick.ask if bias == "BUY" else tick.bid
    if bias == "BUY":
        stop_distance = max(
            entry_price - sweep_extreme + cfg.trigger_tick_size + cfg.stop_atr_buffer * atr,
            cfg.minimum_stop_distance,
        )
    else:
        stop_distance = max(
            sweep_extreme - entry_price + cfg.trigger_tick_size + cfg.stop_atr_buffer * atr,
            cfg.minimum_stop_distance,
        )
    if not math.isfinite(stop_distance) or stop_distance <= 0:
        return None
    if not 0 < cfg.max_spread_to_stop <= 1 or tick.ask - tick.bid > stop_distance * cfg.max_spread_to_stop:
        return None

    target_distance = stop_distance * cfg.reward_risk
    if not math.isfinite(target_distance) or target_distance <= 0:
        return None
    return IfvgEvaluation(
        side=bias,
        reason=f"m5_{bias.lower()}_m1_ifvg_retest_liquidity_sweep",
        stop_distance=stop_distance,
        target_distance=target_distance,
        gap_low=gap_low,
        gap_high=gap_high,
        sweep_extreme=sweep_extreme,
        m5_bias=bias,
        setup_id=(
            f"{bias}:{m1[source_index].time_ms}:{m1[source_index + 2].time_ms}:"
            f"{m1[inversion_index].time_ms}:{gap_low:.12g}:{gap_high:.12g}"
        ),
    )


class IfvgTickCandidate:
    """Closed-bar deduplicated research callback for engine.simulate; not an execution engine."""

    def __init__(self, config: IfvgConfig | None = None):
        self.config = config or IfvgConfig()
        self.emitted_setup_ids: set[str] = set()
        self.evaluations = 0
        self.signals_emitted = 0

    def __call__(self, tick: Tick, m1: Sequence[Bar], m5: Sequence[Bar]) -> Signal | None:
        if not m1:
            return None
        self.evaluations += 1
        result = evaluate_ifvg_candidate(tick, m1, m5, self.config)
        if result is None or result.setup_id in self.emitted_setup_ids:
            return None
        self.emitted_setup_ids.add(result.setup_id)
        self.signals_emitted += 1
        return Signal(
            side=result.side,
            stop_distance=result.stop_distance,
            target_distance=result.target_distance,
            strategy_id=self.config.strategy_id,
        )


def next_one_tick_trail_stop(
    *,
    side: str,
    current_stop: float,
    entry_price: float,
    executable_bid: float,
    executable_ask: float,
    last_advanced_price: float,
    best_favorable_price: float,
    tick_size: float,
    minimum_stop_distance: float,
    net_profit: float,
    round_trip_cost: float,
    tick_value_per_lot: float,
    volume: float,
) -> tuple[float, float] | None:
    """Return one protective grid step and its new reference, or None when not safe yet.

    Inputs must come from verified broker quote/specification and position accounting. This helper
    is research-only and is deliberately not wired to the demo worker.
    """
    values = (
        current_stop, entry_price, executable_bid, executable_ask, last_advanced_price,
        best_favorable_price, tick_size, minimum_stop_distance, net_profit, round_trip_cost,
        tick_value_per_lot, volume,
    )
    if (
        side not in ("BUY", "SELL")
        or not all(math.isfinite(value) for value in values)
        or tick_size <= 0
        or minimum_stop_distance < 0
        or round_trip_cost < 0
        or tick_value_per_lot <= 0
        or volume <= 0
        or executable_ask < executable_bid
        or net_profit <= round_trip_cost + tick_value_per_lot * volume
    ):
        return None

    step = tick_size if side == "BUY" else -tick_size
    if side == "BUY":
        if best_favorable_price - last_advanced_price < tick_size:
            return None
        proposed = current_stop + step
        if proposed <= entry_price or proposed > executable_bid - minimum_stop_distance:
            return None
        reference = last_advanced_price + tick_size
    else:
        if last_advanced_price - best_favorable_price < tick_size:
            return None
        proposed = current_stop + step
        if proposed >= entry_price or proposed < executable_ask + minimum_stop_distance:
            return None
        reference = last_advanced_price - tick_size
    return proposed, reference
