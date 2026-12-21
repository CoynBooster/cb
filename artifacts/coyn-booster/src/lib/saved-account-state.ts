import { freshMonitor, monitorHeartbeatSchema } from "./chart-monitor.server";
import { vpsReportFresh } from "./vps-health";

type Binding = { account_number: string; server: string; symbol: string; received_at: string | Date | null };
type Chart = Binding & { snapshot: unknown };
type Worker = Binding & { report: unknown };

/** Database bindings persist independently of transport freshness. No secrets are returned. */
export function savedAccountState(chart?: Chart, worker?: Worker, now = Date.now()) {
  const wr = worker?.report as { mt5Connected?: boolean; snapshot?: unknown } | null;
  const workerSnapshot = monitorHeartbeatSchema.safeParse(wr?.snapshot);
  const chartSnapshot = monitorHeartbeatSchema.safeParse(chart?.snapshot);
  const workerMatches = worker && workerSnapshot.success && workerSnapshot.data.accountNumber === worker.account_number && workerSnapshot.data.server === worker.server;
  const chartMatches = chart && chartSnapshot.success && chartSnapshot.data.accountNumber === chart.account_number && chartSnapshot.data.server === chart.server;
  const workerOnline = Boolean(workerMatches && wr?.mt5Connected === true && vpsReportFresh(worker?.received_at ? new Date(worker.received_at).toISOString() : null, now));
  const chartOnline = Boolean(chartMatches && freshMonitor(chart?.received_at ?? null, now));
  // A fresh worker wins; otherwise fresh chart, then retain the selected saved binding.
  const binding = workerOnline ? worker : chartOnline ? chart : worker ?? chart;
  const live = workerOnline && workerSnapshot.success ? workerSnapshot.data : chartOnline && chartSnapshot.success ? chartSnapshot.data : null;
  const online = Boolean(live);
  return {
    connected: online, bridgeLive: online, monitoringConfigured: Boolean(binding),
    bridgeMode: workerOnline ? "outbound-worker" : chartOnline ? "chart-monitor" : "bridge-pending",
    bridgeNotice: online ? "Account reports are current. Viewing this page does not activate trading." : binding ? "Account saved. Connection offline or waiting for a fresh report; no password re-entry or new token needed." : "No account is saved for this signed-in website user.",
    lastReportAt: binding?.received_at ?? null,
    marketMode: "metals_crypto", activeSymbol: binding?.symbol ?? "XAUUSD",
    accountNumber: binding?.account_number ?? null, accountIdLastFour: binding?.account_number.slice(-4) ?? null,
    server: binding?.server ?? null, isDemo: binding ? true : null,
    botRunning: false, realTradingAllowed: false, liveQuote: null, analysis: null,
    lotSize: 0.01, stakeAmount: 1, takeProfitUsd: 5,
    currency: live?.currency ?? null, balance: live?.balance ?? null, equity: live?.equity ?? null,
    freeMargin: live?.freeMargin ?? null, usedMargin: live?.usedMargin ?? null, floatingProfit: live?.floatingProfit ?? null,
    positions: live?.positions ?? [], history: live?.history ?? [], leverage: live?.leverage ?? null,
    session: null, sessionHistory: [], stats: {
      wins: live?.wins ?? 0, losses: live?.losses ?? 0,
      winRate: live && live.wins + live.losses > 0 ? live.wins / (live.wins + live.losses) * 100 : null,
      netClosedProfit: live?.netClosedProfit ?? 0,
    }, lastCommandResult: null,
  };
}
