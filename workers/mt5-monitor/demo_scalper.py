"""Original deterministic M1 scalping candidate; demo research only.

Not a reproduction of a commercial EA and not measured HFT. No network/model
calls or orders occur here. All prices/contract specifications must come from
the connected terminal. Closed candles only; no automatic parameter learning.
"""
from dataclasses import dataclass
import math


@dataclass(frozen=True)
class ScalpingPolicy:
    risk_percent: float = 0.25
    fixed_lots: float | None = None
    reward_risk: float = 1.5
    atr_stop_multiple: float = 1.5
    max_spread_points: float = 30
    spread_filter_enabled: bool = True
    max_cost_fraction_of_target: float = 0.2
    max_tick_age_ms: int = 2000
    max_daily_loss_percent: float = 2
    max_weekly_loss_percent: float = 5
    max_drawdown_percent: float = 5
    max_loss_streak: int = 3
    cooldown_seconds: int = 60


def finite(*values):
    return all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in values)


def ema(values, period):
    value = sum(values[:period]) / period
    for price in values[period:]:
        value += (price - value) * 2 / (period + 1)
    return value


def analyze_m1(candles, now_ms):
    """60+ chronologically ordered CLOSED one-minute bars with UTC epoch time."""
    wait = lambda reason: {"signal": "WAIT", "reason": reason}
    if len(candles) < 60 or not finite(now_ms):
        return wait("At least 60 closed M1 candles and a valid clock are required.")
    for i, c in enumerate(candles):
        if not all(key in c for key in ("time", "open", "high", "low", "close")):
            return wait("Incomplete candle data.")
        if not finite(*(c[key] for key in ("time", "open", "high", "low", "close"))):
            return wait("Non-finite candle data.")
        if c["low"] <= 0 or c["low"] > min(c["open"], c["close"]) or c["high"] < max(c["open"], c["close"]):
            return wait("Invalid OHLC data.")
        if c["time"] * 1000 + 60000 > now_ms:
            return wait("An unfinished candle cannot generate a signal.")
        if i and c["time"] - candles[i - 1]["time"] != 60:
            return wait("M1 candles contain a gap or duplicate.")
    last = candles[-1]
    if now_ms - (last["time"] * 1000 + 60000) > 90000:
        return wait("Closed candles are stale.")
    closes = [c["close"] for c in candles]
    fast, slow = ema(closes, 9), ema(closes, 21)
    diffs = [closes[i] - closes[i - 1] for i in range(len(closes) - 14, len(closes))]
    gains = sum(max(d, 0) for d in diffs)
    losses = sum(max(-d, 0) for d in diffs)
    rsi = 50 if gains == losses == 0 else 100 if losses == 0 else 100 - 100 / (1 + gains / losses)
    atr = sum(max(candles[i]["high"] - candles[i]["low"], abs(candles[i]["high"] - candles[i - 1]["close"]), abs(candles[i]["low"] - candles[i - 1]["close"])) for i in range(len(candles) - 14, len(candles))) / 14
    if atr <= 0:
        return wait("No measurable volatility.")
    prior = candles[-11:-1]
    prev = candles[-2]
    prior_high = max(c["high"] for c in prior)
    prior_low = min(c["low"] for c in prior)
    body = abs(last["close"] - last["open"])
    rng = max(last["high"] - last["low"], 1e-9)
    body_ratio = body / rng
    upper_wick = last["high"] - max(last["open"], last["close"])
    lower_wick = min(last["open"], last["close"]) - last["low"]

    # Combined deterministic closed-candle confluence:
    # 1) Closed-bar breakout + EMA9/21 trend + healthy RSI
    # 2) Trend pullback continuation (prior bar tested EMA zone, latest bar resumes with strong body)
    # 3) Liquidity sweep reversal (8-bar sweep + rejection wick >= 40% closing back in reversal direction)
    side = "WAIT"
    reason = "No aligned closed-bar breakout; no trade."
    if fast > slow and last["close"] > prior_high and 50 < rsi < 80:
        side = "BUY"
        reason = "Closed M1 breakout with EMA alignment and RSI filter."
    elif fast < slow and last["close"] < prior_low and 20 < rsi < 50:
        side = "SELL"
        reason = "Closed M1 breakout with EMA alignment and RSI filter."
    elif (
        fast > slow
        and prev["low"] <= max(fast, slow) * 1.0005
        and last["close"] > last["open"]
        and last["close"] > prev["high"]
        and body_ratio >= 0.55
        and 48 < rsi < 78
    ):
        side = "BUY"
        reason = "Closed M1 trend pullback continuation with EMA alignment."
    elif (
        fast < slow
        and prev["high"] >= min(fast, slow) * 0.9995
        and last["close"] < last["open"]
        and last["close"] < prev["low"]
        and body_ratio >= 0.55
        and 22 < rsi < 52
    ):
        side = "SELL"
        reason = "Closed M1 trend pullback continuation with EMA alignment."
    else:
        sweep_window = candles[-9:-1]
        sweep_low = min(c["low"] for c in sweep_window)
        sweep_high = max(c["high"] for c in sweep_window)
        if last["low"] < sweep_low and last["close"] > sweep_low and last["close"] > last["open"] and lower_wick / rng >= 0.40 and 25 < rsi < 65:
            side = "BUY"
            reason = "Closed M1 liquidity-sweep rejection reversal (BUY)."
        elif last["high"] > sweep_high and last["close"] < sweep_high and last["close"] < last["open"] and upper_wick / rng >= 0.40 and 35 < rsi < 75:
            side = "SELL"
            reason = "Closed M1 liquidity-sweep rejection reversal (SELL)."

    return {"signal": side, "reason": reason, "atr": atr, "ema9": fast, "ema21": slow, "rsi14": rsi, "barTime": last["time"]}


def plan_demo_order(*, policy, analysis, spec, tick, account, controls, now_ms):
    """Returns a proposed order or rejection. Inputs are not proof of identity."""
    reject = lambda reason: {"accepted": False, "reason": reason}
    fields = (policy.risk_percent, policy.reward_risk, policy.atr_stop_multiple, policy.max_spread_points,
              policy.max_cost_fraction_of_target, policy.max_tick_age_ms, policy.max_daily_loss_percent,
              policy.max_drawdown_percent, policy.max_loss_streak, policy.cooldown_seconds, policy.max_weekly_loss_percent)
    if type(policy.spread_filter_enabled) is not bool or not finite(*fields) or min(fields) <= 0 or policy.risk_percent > 2 or not 1 <= policy.reward_risk <= 3:
        return reject("Invalid research risk policy.")
    if account.get("demo") is not True or account.get("connected") is not True:
        return reject("Verified connected demo account required.")
    if controls.get("armed") is not True or controls.get("stop") is not False:
        return reject("Manual activation required and emergency stop must be clear.")
    if controls.get("sessionAllowed") is not True or controls.get("newsSafe") is not True:
        return reject("Session/news window is not verified safe.")
    numbers = [now_ms, tick.get("timeMs"), tick.get("bid"), tick.get("ask"), account.get("equity"), controls.get("dailyLossPercent"), controls.get("weeklyLossPercent"), controls.get("drawdownPercent"), controls.get("lossStreak"), controls.get("openPositions")]
    if not finite(*numbers) or any(v < 0 for v in numbers):
        return reject("Missing or invalid market/account/risk data.")
    if controls["openPositions"] != 0:
        return reject("One-position cap: existing exposure blocks entry.")
    if controls["dailyLossPercent"] >= policy.max_daily_loss_percent or controls["weeklyLossPercent"] >= policy.max_weekly_loss_percent or controls["drawdownPercent"] >= policy.max_drawdown_percent or controls["lossStreak"] >= policy.max_loss_streak:
        return reject("Account risk limit reached.")
    last_order = controls.get("lastOrderMs")
    if last_order is not None and (not finite(last_order) or last_order > now_ms or now_ms - last_order < policy.cooldown_seconds * 1000):
        return reject("Cooldown is active or invalid.")
    if tick["timeMs"] > now_ms or now_ms - tick["timeMs"] > policy.max_tick_age_ms or tick["bid"] <= 0 or tick["ask"] < tick["bid"]:
        return reject("Stale, crossed or invalid quote.")
    required = ("point", "tickSize", "tickValueLoss", "volumeMin", "volumeMax", "volumeStep", "stopsLevelPoints", "commissionRoundTurnPerLot")
    if not finite(*(spec.get(key) for key in required)) or any(spec[key] <= 0 for key in required[:6]) or spec["volumeMin"] > spec["volumeMax"] or min(spec["stopsLevelPoints"], spec["commissionRoundTurnPerLot"]) < 0:
        return reject("Broker contract/cost specifications are incomplete.")
    spread = tick["ask"] - tick["bid"]
    if policy.spread_filter_enabled and spread / spec["point"] > policy.max_spread_points:
        return reject("Actual spread exceeds the configured limit.")
    side = analysis.get("signal")
    if side not in ("BUY", "SELL") or not finite(analysis.get("atr"), analysis.get("barTime")) or analysis["atr"] <= 0:
        return reject("No valid strategy entry.")
    closed_at = analysis["barTime"] * 1000 + 60000
    if closed_at > now_ms or now_ms - closed_at > 90000:
        return reject("Strategy signal is unfinished or expired.")
    size = spec["tickSize"]
    distance = max(analysis["atr"] * policy.atr_stop_multiple, spec["stopsLevelPoints"] * spec["point"] + spread + size)
    entry = tick["ask"] if side == "BUY" else tick["bid"]
    sl = math.floor((entry - distance) / size) * size if side == "BUY" else math.ceil((entry + distance) / size) * size
    actual_distance = abs(entry - sl)
    tp = math.ceil((entry + actual_distance * policy.reward_risk) / size) * size if side == "BUY" else math.floor((entry - actual_distance * policy.reward_risk) / size) * size
    if min(sl, tp) <= 0:
        return reject("Invalid protective price levels.")
    loss_per_lot = actual_distance / size * spec["tickValueLoss"] + spec["commissionRoundTurnPerLot"]
    risk_budget = account["equity"] * policy.risk_percent / 100
    if policy.fixed_lots is not None and (not finite(policy.fixed_lots) or policy.fixed_lots<=0):
        return reject("Invalid explicit demo fixed-lot setting.")
    raw = min(spec["volumeMax"], risk_budget / loss_per_lot) if policy.fixed_lots is None else policy.fixed_lots
    volume = math.floor((raw + 1e-12) / spec["volumeStep"]) * spec["volumeStep"]
    info={"riskBudget":risk_budget,"minimumLotRisk":spec["volumeMin"]*loss_per_lot,"requestedLotRisk":volume*loss_per_lot,"riskPercent":policy.risk_percent,"sizingMode":"fixed" if policy.fixed_lots is not None else "automatic"}
    if policy.fixed_lots is not None and (volume>spec["volumeMax"] or abs(volume-policy.fixed_lots)>1e-7):
        return {**reject("Fixed lot violates broker volume maximum or step."),**info}
    if volume < spec["volumeMin"] or volume <= 0 or volume * loss_per_lot > risk_budget + 1e-8:
        return {**reject("Requested/minimum lot exceeds the explicit demo risk budget." if policy.fixed_lots is not None else "Broker minimum lot exceeds the risk budget."),**info}
    cost_per_lot = spread / size * spec["tickValueLoss"] + spec["commissionRoundTurnPerLot"]
    target_per_lot = abs(tp - entry) / size * spec["tickValueLoss"]
    if cost_per_lot > target_per_lot * policy.max_cost_fraction_of_target:
        return reject("Spread plus commission is too large relative to the target.")
    return {**info,"accepted": True, "side": side, "entry": entry, "sl": sl, "tp": tp,
            "volume": round(volume, 8), "budget": risk_budget, "modeledLoss": volume * loss_per_lot,
            "modeledRoundTripCost": volume * cost_per_lot,
            "signalId": f"m1-breakout-v1:{analysis['barTime']}:{side}",
            "reason": analysis.get("reason", "Validated research signal"), "executionEnabled": False}
