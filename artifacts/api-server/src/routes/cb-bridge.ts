import { heartbeatSchema } from "../lib/bridge-payload";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { z } from "zod";
import {
  cbMt5BridgesTable,
  db,
  type CbMt5BridgeRow,
  type Mt5HistoryItem,
  type Mt5PositionItem,
} from "@workspace/db";
import { getSignedInUserId } from "../lib/cb-auth";

const router: IRouter = Router();

const setupSchema = z.object({
  accountId: z.string().trim().regex(/^[0-9]{1,20}$/),
  server: z.string().trim().min(2).max(128),
  activeSymbol: z.enum(["XAUUSDm", "BTCUSDm"]).optional(),
});

const botControlSchema = z.object({
  running: z.boolean().optional(),
  activeSymbol: z.enum(["XAUUSDm", "BTCUSDm"]).optional(),
});


function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function serializeState(row: CbMt5BridgeRow | undefined) {
  if (!row) {
    return {
      configured: false,
      accountNumber: null,
      accountIdLastFour: null,
      server: null,
      isDemo: null,
      eaOnline: false,
      lastHeartbeatAt: null,
      botRunning: false,
      marketMode: "metals_crypto",
      activeSymbol: "XAUUSDm" as const,
      currency: null,
      balance: null,
      equity: null,
      freeMargin: null,
      usedMargin: null,
      floatingProfit: null,
      positions: [] as Mt5PositionItem[],
      history: [] as Mt5HistoryItem[],
      stats: {
        wins: 0,
        losses: 0,
        winRate: null as number | null,
        netClosedProfit: 0,
      },
      pendingCommand: null as string | null,
      lastCommandResult: null as string | null,
    };
  }

  const now = Date.now();
  const lastHbMs = row.lastHeartbeatAt ? row.lastHeartbeatAt.getTime() : 0;
  const eaOnline = Boolean(lastHbMs && now - lastHbMs < 60_000);
  const totalTrades = row.winsCount + row.lossesCount;
  const winRate =
    totalTrades > 0 ? Number(((row.winsCount / totalTrades) * 100).toFixed(1)) : null;

  return {
    configured: true,
    accountNumber: row.accountNumber,
    accountIdLastFour: row.accountNumber.slice(-4),
    server: row.server,
    isDemo: row.isDemo,
    eaOnline,
    lastHeartbeatAt: row.lastHeartbeatAt ? row.lastHeartbeatAt.toISOString() : null,
    botRunning: row.botRunning,
    activeSymbol: row.activeSymbol === "BTCUSDm" ? ("BTCUSDm" as const) : ("XAUUSDm" as const),
    currency: row.currency,
    balance: row.balance,
    equity: row.equity,
    freeMargin: row.freeMargin,
    usedMargin: row.usedMargin,
    floatingProfit: row.floatingProfit,
    positions: Array.isArray(row.positionsJson) ? row.positionsJson : [],
    history: Array.isArray(row.historyJson) ? row.historyJson : [],
    stats: {
      wins: row.winsCount,
      losses: row.lossesCount,
      winRate,
      netClosedProfit: row.netClosedProfit,
    },
    pendingCommand: row.pendingCommand,
    lastCommandResult: row.lastCommandResult,
  };
}

router.get("/cb/bridge/state", async (request, response) => {
  const userId = getSignedInUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in to view your bot." });

  const [row] = await db
    .select()
    .from(cbMt5BridgesTable)
    .where(eq(cbMt5BridgesTable.userId, userId))
    .limit(1);

  return response.json(serializeState(row));
});

router.post("/cb/bridge/setup", async (request, response) => {
  const userId = getSignedInUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in before connecting your account." });

  const parsed = setupSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({
      error: "Enter a valid numeric MT5 Account Number and Broker Server.",
    });
  }

  const [previous] = await db.select().from(cbMt5BridgesTable).where(eq(cbMt5BridgesTable.userId, userId)).limit(1);
  if (previous?.botRunning || previous?.pendingCommand?.startsWith("DERIV_IN_FLIGHT:")) {
    return response.status(409).json({ error: "Stop the bot and reconcile any unsettled order before changing bridge accounts." });
  }
  const { accountId, server, activeSymbol } = parsed.data;
  const bridgeToken = `cb_${randomBytes(24).toString("hex")}`;
  const bridgeTokenHash = hashToken(bridgeToken);
  const isDemo = null; // Only the authenticated terminal can attest account mode.
  const now = new Date();

  const [row] = await db
    .insert(cbMt5BridgesTable)
    .values({
      userId,
      accountNumber: accountId,
      server,
      bridgeTokenHash,
      botRunning: false,
      activeSymbol: activeSymbol ?? "XAUUSDm",
      isDemo,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: cbMt5BridgesTable.userId,
      set: {
        accountNumber: accountId,
        server,
        botRunning: false,
        pendingCommand: null,
        lastHeartbeatAt: null,
        balance: null, equity: null, positionsJson: [], historyJson: [],
        marketMode: "metals_crypto",
        bridgeTokenHash,
        isDemo,
        activeSymbol: activeSymbol ?? "XAUUSDm",
        updatedAt: now,
      },
    })
    .returning();

  return response.json({
    bridgeToken,
    state: serializeState(row),
  });
});

router.post("/cb/bridge/bot", async (request, response) => {
  const userId = getSignedInUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in to control your bot." });

  const parsed = botControlSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: "Invalid bot control request." });
  }

  const [existing] = await db
    .select()
    .from(cbMt5BridgesTable)
    .where(eq(cbMt5BridgesTable.userId, userId))
    .limit(1);

  if (!existing) {
    return response.status(404).json({ error: "Connect an MT5 account first." });
  }

  if (parsed.data.running === true) {
    return response.status(503).json({ error: "MT5 strategy execution is not validated. Monitoring only; automation remains disabled." });
  }
  const [updated] = await db
    .update(cbMt5BridgesTable)
    .set({
      ...(typeof parsed.data.running === "boolean" ? { botRunning: parsed.data.running } : {}),
      ...(parsed.data.activeSymbol ? { activeSymbol: parsed.data.activeSymbol } : {}),
      updatedAt: new Date(),
    })
    .where(eq(cbMt5BridgesTable.userId, userId))
    .returning();

  return response.json({ state: serializeState(updated) });
});

router.post("/cb/bridge/test-trade", async (request, response) => {
  const userId = getSignedInUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in to run a demo test trade." });

  const [existing] = await db
    .select()
    .from(cbMt5BridgesTable)
    .where(eq(cbMt5BridgesTable.userId, userId))
    .limit(1);

  if (!existing) {
    return response.status(404).json({ error: "Connect your demo MT5 account first." });
  }
  if (existing.isDemo !== true) {
    return response.status(403).json({
      error: "Test trades are locked to Demo accounts only and are blocked on real accounts.",
    });
  }

  return response.status(503).json({ error: "Demo order testing requires a validated idempotent execution worker. No trade was queued." });
});

router.delete("/cb/bridge/disconnect", async (request, response) => {
  const userId = getSignedInUserId(request);
  if (!userId) return response.status(401).json({ error: "Sign in to disconnect." });

  await db.update(cbMt5BridgesTable).set({
    botRunning: false, bridgeTokenHash: hashToken(randomBytes(32).toString("hex")),
    lastHeartbeatAt: null, balance: null, equity: null, freeMargin: null, usedMargin: null,
    floatingProfit: null, positionsJson: [], historyJson: [], lastCommandResult: "Account disconnected.", updatedAt: new Date(),
  }).where(eq(cbMt5BridgesTable.userId, userId));
  return response.json({ configured: false });
});

// Called directly by the free CB_MT5_Bridge.mq5 Expert Advisor inside MetaTrader 5
router.post("/cb/bridge/heartbeat", async (request, response) => {
  const rawToken =
    typeof request.headers["x-cb-bridge-token"] === "string"
      ? request.headers["x-cb-bridge-token"].trim()
      : "";

  if (!rawToken) {
    return response.status(401).json({ error: "Missing X-CB-Bridge-Token header." });
  }

  const tokenHash = hashToken(rawToken);
  const [existing] = await db
    .select()
    .from(cbMt5BridgesTable)
    .where(eq(cbMt5BridgesTable.bridgeTokenHash, tokenHash))
    .limit(1);

  if (!existing) {
    return response.status(401).json({ error: "Invalid bridge token." });
  }

  const parsed = heartbeatSchema.safeParse(request.body);
  if (!parsed.success) {
    return response.status(400).json({ error: "Invalid heartbeat payload." });
  }

  const data = parsed.data;
  if (data.accountNumber !== existing.accountNumber || data.server !== existing.server || typeof data.isDemo !== "boolean") {
    return response.status(409).json({ error: "Heartbeat identity must match the bound MT5 account and exact server, including its actual account mode." });
  }
  const now = new Date();
  const [updated] = await db
    .update(cbMt5BridgesTable)
    .set({
      ...(data.accountNumber ? { accountNumber: data.accountNumber } : {}),
      ...(data.server ? { server: data.server } : {}),
      ...(data.isDemo !== undefined ? { isDemo: data.isDemo } : {}),
      ...(data.currency !== undefined ? { currency: data.currency } : {}),
      ...(data.balance !== undefined ? { balance: data.balance } : {}),
      ...(data.equity !== undefined ? { equity: data.equity } : {}),
      ...(data.freeMargin !== undefined ? { freeMargin: data.freeMargin } : {}),
      ...(data.usedMargin !== undefined ? { usedMargin: data.usedMargin } : {}),
      ...(data.floatingProfit !== undefined ? { floatingProfit: data.floatingProfit } : {}),
      ...(data.positions !== undefined ? { positionsJson: data.positions } : {}),
      ...(data.history !== undefined ? { historyJson: data.history } : {}),
      ...(data.wins !== undefined ? { winsCount: data.wins } : {}),
      ...(data.losses !== undefined ? { lossesCount: data.losses } : {}),
      ...(data.netClosedProfit !== undefined ? { netClosedProfit: data.netClosedProfit } : {}),
      ...(data.commandAck && existing.pendingCommand === data.commandAck
        ? { pendingCommand: null }
        : {}),
      ...(data.commandResult ? { lastCommandResult: data.commandResult } : {}),
      lastHeartbeatAt: now,
      updatedAt: now,
    })
    .where(eq(cbMt5BridgesTable.userId, existing.userId))
    .returning();

  return response.json({
    ok: true,
    botRunning: false,
    activeSymbol: updated.activeSymbol,
    pendingCommand: "", // Legacy commands cannot execute without a validated command ledger.
    profitLockUsd: 2.0,
  });
});

export default router;
