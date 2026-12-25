import WebSocket from "ws";
import type { TickwireCandle, TickwireCurrentPrice } from "./tickwire-execution.server";

/**
 * One server-side Tickwire WebSocket for the selected account (read-only key).
 * Protocol: https://tickwire.io/docs/streaming/ (documented by Tickwire as subject to change,
 * so every field is checked before use and the worker falls back to REST when data is stale).
 */
export type StreamTimeframe = "1m" | "5m" | "15m";
const TIMEFRAME_SECONDS: Record<StreamTimeframe, number> = { "1m": 60, "5m": 300, "15m": 900 };
const MAX_BARS = 300;
const SILENCE_MS = 60_000;
const BACKOFF_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

export type StreamSocket = {
  send(data: string): void;
  close(): void;
  terminate?(): void;
  on(event: "open" | "message" | "close" | "error", listener: (...args: any[]) => void): unknown;
};
export type StreamSocketFactory = (url: string, headers: Record<string, string>) => StreamSocket;

const defaultFactory: StreamSocketFactory = (url, headers) =>
  new WebSocket(url, { headers, maxPayload: 16 * 1024 * 1024, handshakeTimeout: 15_000 }) as unknown as StreamSocket;

type Series = { bars: Map<number, TickwireCandle>; seeded: boolean };

export class TickwireStream {
  private socket: StreamSocket | null = null;
  private symbols = new Set<string>();
  private series = new Map<string, Series>();
  private prices = new Map<string, TickwireCurrentPrice & { receivedAt: number }>();
  private positions = new Map<string, Record<string, unknown>>();
  private orders = new Map<string, Record<string, unknown>>();
  private account: Record<string, number> | null = null;
  private sessionId: string | null = null;
  private lastSeq: number | null = null;
  private subscribed = false;
  private brokerConnected: boolean | null = null;
  private lastFrameAt = 0;
  private attempts = 0;
  private reconnectAt = 0;
  private connectStartedAt = 0;
  private lastError: string | null = null;
  private stopped = false;

  constructor(
    readonly accountId: string,
    private readonly apiKey: string,
    private readonly factory: StreamSocketFactory = defaultFactory,
    private readonly now: () => number = Date.now,
  ) {}

  /** Idempotent: opens at most one socket and subscribes each symbol once per connection. */
  ensure(symbols: string[]): void {
    if (this.stopped) return;
    const added = symbols.filter((s) => s && !this.symbols.has(s));
    for (const symbol of added) this.symbols.add(symbol);
    const now = this.now();
    if (this.socket) {
      const quietSince = Math.max(this.lastFrameAt, this.connectStartedAt);
      if (now - quietSince > SILENCE_MS) {
        this.lastError = "No data for 60 seconds; reconnecting.";
        this.drop();
      } else if (this.subscribed && added.length > 0) {
        this.send({ type: "subscribe", marketData: added.map(marketData) });
      }
      return;
    }
    if (now >= this.reconnectAt) this.open();
  }

  private open(): void {
    this.connectStartedAt = this.now();
    let socket: StreamSocket;
    try {
      socket = this.factory(
        `wss://api.tickwire.io/users/current/accounts/${encodeURIComponent(this.accountId)}/ws`,
        { "auth-token": this.apiKey },
      );
    } catch {
      this.lastError = "Could not open the Tickwire stream.";
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    this.subscribed = false;
    socket.on("open", () => {
      if (this.socket !== socket) return;
      const resume = this.sessionId !== null && this.lastSeq !== null;
      this.send({
        type: "subscribe",
        sync: resume
          ? { sessionId: this.sessionId, lastSeq: this.lastSeq }
          : { startingHistoryTime: new Date(this.now()).toISOString(), sessionId: null, lastSeq: null },
        marketData: [...this.symbols].map(marketData),
      });
    });
    socket.on("message", (data: unknown) => {
      if (this.socket !== socket) return;
      let frame: unknown;
      try {
        frame = JSON.parse(String(data));
      } catch {
        return;
      }
      if (frame && typeof frame === "object") this.handle(frame as Record<string, any>);
    });
    socket.on("error", (error: Error) => {
      if (this.socket !== socket) return;
      const status = /Unexpected server response: (\d+)/.exec(error?.message || "")?.[1];
      this.lastError = status
        ? `Tickwire refused the stream (HTTP ${status}).`
        : "Tickwire stream network error.";
    });
    socket.on("close", (code: number) => {
      if (this.socket !== socket) return;
      // 4001: the session moved to another socket. Do not fight for it.
      if (code === 4001) this.sessionId = null;
      this.socket = null;
      this.subscribed = false;
      this.brokerConnected = null;
      if (!this.stopped) {
        this.lastError ??= `Stream closed (code ${code}).`;
        this.scheduleReconnect();
      }
    });
  }

  private scheduleReconnect(): void {
    this.reconnectAt = this.now() + BACKOFF_MS[Math.min(this.attempts, BACKOFF_MS.length - 1)];
    this.attempts += 1;
  }

  private drop(): void {
    const socket = this.socket;
    this.socket = null;
    this.subscribed = false;
    this.brokerConnected = null;
    if (socket) {
      if (socket.terminate) socket.terminate();
      else socket.close();
    }
    this.scheduleReconnect();
  }

  private send(value: unknown): void {
    try {
      this.socket?.send(JSON.stringify(value));
    } catch {
      this.lastError = "Could not send to the Tickwire stream.";
    }
  }

  /** Candles held before a full resync may have gaps, so they must be seeded again. */
  private resetState(): void {
    this.series.clear();
    this.prices.clear();
    this.positions.clear();
    this.orders.clear();
    this.account = null;
  }

  private handle(frame: Record<string, any>): void {
    const type = String(frame.type || "");
    const seq = typeof frame.seq === "number" ? frame.seq : null;
    if (seq !== null && this.lastSeq !== null && seq <= this.lastSeq && type !== "subscribed" && type !== "synchronizationStarted") return;
    this.lastFrameAt = this.now();
    if (seq !== null) this.lastSeq = seq;

    switch (type) {
      case "subscribed":
      case "resumed":
        this.subscribed = true;
        this.attempts = 0;
        this.lastError = null;
        if (typeof frame.sessionId === "string") this.sessionId = frame.sessionId;
        break;
      case "synchronizationStarted":
        this.resetState();
        if (typeof frame.sessionId === "string") this.sessionId = frame.sessionId;
        break;
      case "brokerConnectionStatus":
        this.brokerConnected = frame.connected === true;
        break;
      case "health": {
        const health = frame.health ?? frame;
        if (typeof health.connected === "boolean") this.brokerConnected = health.connected;
        break;
      }
      case "accountInformation":
      case "accountInformationUpdated":
        this.setAccount(frame.accountInformation);
        break;
      case "positions":
        this.replace(this.positions, frame.positions);
        break;
      case "positionUpdated":
        this.upsert(this.positions, frame.position);
        break;
      case "positionRemoved":
        this.positions.delete(String(frame.positionId ?? frame.position?.id));
        break;
      case "orders":
        this.replace(this.orders, frame.orders);
        break;
      case "orderUpdated":
        this.upsert(this.orders, frame.order);
        break;
      case "orderCompleted":
        this.orders.delete(String(frame.orderId ?? frame.order?.id));
        break;
      case "prices":
        for (const price of list(frame.prices)) this.quote(price.symbol, price.bid, price.ask, price.time);
        this.setAccount(frame);
        break;
      case "ticks":
        for (const tick of list(frame.ticks)) this.quote(tick.symbol, tick.bid, tick.ask, tick.time);
        break;
      case "candles":
        for (const candle of list(frame.candles)) this.brokerCandle(candle);
        break;
      case "error":
        this.lastError = String(frame.message || frame.error || "Tickwire stream error.").slice(0, 200);
        break;
      case "warning":
        if (frame.code === "slow_consumer") {
          this.lastSeq = typeof frame.firstMissingSeq === "number" ? frame.firstMissingSeq - 1 : null;
          this.drop();
        }
        break;
    }
  }

  private setAccount(value: unknown): void {
    if (!value || typeof value !== "object") return;
    const next = { ...(this.account ?? {}) };
    for (const key of ["balance", "equity", "margin", "freeMargin", "marginLevel"]) {
      const n = (value as Record<string, unknown>)[key];
      if (typeof n === "number" && Number.isFinite(n)) next[key] = n;
    }
    if (Object.keys(next).length) this.account = next;
  }

  private replace(map: Map<string, Record<string, unknown>>, items: unknown): void {
    map.clear();
    for (const item of list(items)) this.upsert(map, item);
  }

  private upsert(map: Map<string, Record<string, unknown>>, item: any): void {
    if (item && item.id !== undefined) map.set(String(item.id), item);
  }

  private quote(symbol: unknown, bidValue: unknown, askValue: unknown, time: unknown): void {
    const bid = Number(bidValue);
    const ask = Number(askValue);
    const ms = Date.parse(String(time));
    if (typeof symbol !== "string" || !(bid > 0) || !(ask >= bid)) return;
    this.prices.set(symbol, { symbol, bid, ask, spreadPrice: ask - bid, receivedAt: this.now() });
    if (!Number.isFinite(ms)) return;
    for (const timeframe of ["1m", "5m"] as const) {
      const size = TIMEFRAME_SECONDS[timeframe];
      const start = Math.floor(ms / 1000 / size) * size;
      const series = this.seriesFor(symbol, timeframe);
      const bar = series.bars.get(start);
      if (bar) {
        bar.high = Math.max(bar.high, bid);
        bar.low = Math.min(bar.low, bid);
        bar.close = bid;
      } else {
        this.put(series, { time: start, open: bid, high: bid, low: bid, close: bid });
      }
    }
  }

  /** Broker candles replace the ones built from quotes. */
  private brokerCandle(raw: any): void {
    const timeframe = raw?.timeframe as StreamTimeframe;
    const ms = Date.parse(String(raw?.time));
    const [open, high, low, close] = [raw?.open, raw?.high, raw?.low, raw?.close].map(Number);
    if (typeof raw?.symbol !== "string" || !TIMEFRAME_SECONDS[timeframe] || !Number.isFinite(ms)) return;
    if (![open, high, low, close].every((n) => n > 0)) return;
    this.put(this.seriesFor(raw.symbol, timeframe), { time: Math.floor(ms / 1000), open, high, low, close });
  }

  private seriesFor(symbol: string, timeframe: StreamTimeframe): Series {
    const key = `${symbol}|${timeframe}`;
    let series = this.series.get(key);
    if (!series) this.series.set(key, (series = { bars: new Map(), seeded: false }));
    return series;
  }

  private put(series: Series, bar: TickwireCandle): void {
    series.bars.set(bar.time, bar);
    if (series.bars.size > MAX_BARS) series.bars.delete(Math.min(...series.bars.keys()));
  }

  get connected(): boolean {
    return (
      this.socket !== null &&
      this.subscribed &&
      this.brokerConnected !== false &&
      this.lastFrameAt > 0 &&
      this.now() - this.lastFrameAt <= SILENCE_MS
    );
  }

  price(symbol: string, maxAgeMs = 5_000): TickwireCurrentPrice | null {
    const value = this.prices.get(symbol);
    if (!this.connected || !value || this.now() - value.receivedAt > maxAgeMs) return null;
    return { symbol, bid: value.bid, ask: value.ask, spreadPrice: value.spreadPrice, timeMs: value.receivedAt };
  }

  /** History comes once from REST; the stream keeps it current. */
  seed(symbol: string, timeframe: StreamTimeframe, candles: TickwireCandle[]): void {
    if (!this.connected || !this.symbols.has(symbol) || candles.length === 0) return;
    const series = this.seriesFor(symbol, timeframe);
    for (const candle of candles) this.put(series, { ...candle });
    series.seeded = true;
  }

  /** Closed candles only. Null when history is missing, has a gap at the end, or data is stale. */
  candles(symbol: string, timeframe: StreamTimeframe, limit: number): TickwireCandle[] | null {
    const series = this.series.get(`${symbol}|${timeframe}`);
    if (!series?.seeded || !this.price(symbol, 15_000)) return null;
    const size = TIMEFRAME_SECONDS[timeframe];
    const nowSec = this.now() / 1000;
    const closed = [...series.bars.values()]
      .filter((bar) => bar.time + size <= nowSec)
      .sort((a, b) => a.time - b.time);
    const last = closed.at(-1);
    if (!last || nowSec - last.time > size * 2 + 5) return null;
    return closed.slice(-limit).map((bar) => ({ ...bar }));
  }

  snapshot() {
    const now = this.now();
    return {
      status: this.connected ? ("connected" as const) : this.socket ? ("connecting" as const) : ("disconnected" as const),
      accountId: this.accountId,
      brokerConnected: this.brokerConnected,
      lastFrameAt: this.lastFrameAt ? new Date(this.lastFrameAt).toISOString() : null,
      lastError: this.lastError,
      account: this.account,
      openPositions: this.positions.size,
      pendingOrders: this.orders.size,
      symbols: [...this.symbols].map((symbol) => {
        const price = this.prices.get(symbol);
        const lastBar = (timeframe: StreamTimeframe) => {
          const bars = this.series.get(`${symbol}|${timeframe}`)?.bars;
          if (!bars?.size) return null;
          const bar = bars.get(Math.max(...bars.keys()))!;
          return { ...bar, time: new Date(bar.time * 1000).toISOString() };
        };
        return {
          symbol,
          bid: price?.bid ?? null,
          ask: price?.ask ?? null,
          ageSeconds: price ? Math.round((now - price.receivedAt) / 1000) : null,
          m1: lastBar("1m"),
          m5: lastBar("5m"),
        };
      }),
    };
  }

  close(): void {
    this.stopped = true;
    const socket = this.socket;
    this.socket = null;
    this.subscribed = false;
    socket?.close();
  }
}

function marketData(symbol: string) {
  return {
    symbol,
    subscriptions: [
      { type: "quotes", intervalInMilliseconds: 500 },
      { type: "ticks" },
      { type: "candles", timeframe: "1m" },
      { type: "candles", timeframe: "5m" },
      { type: "candles", timeframe: "15m" },
    ],
  };
}

function list(value: unknown): any[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === "object") : [];
}

let active: TickwireStream | null = null;

/** Keeps exactly one stream, always for the given account. */
export function ensureTickwireStream(
  env: Record<string, string | undefined>,
  symbols: string[],
  factory?: StreamSocketFactory,
): TickwireStream | null {
  const accountId = env.TICKWIRE_ACCOUNT_ID?.trim();
  const apiKey = env.TICKWIRE_API_KEY?.trim();
  if (!accountId || !apiKey) {
    stopTickwireStream();
    return null;
  }
  if (active?.accountId !== accountId) {
    stopTickwireStream();
    active = new TickwireStream(accountId, apiKey, factory);
  }
  active.ensure(symbols);
  return active;
}

export function getTickwireStream(accountId: string | undefined): TickwireStream | null {
  return accountId && active?.accountId === accountId.trim() ? active : null;
}

export function stopTickwireStream(): void {
  active?.close();
  active = null;
}
