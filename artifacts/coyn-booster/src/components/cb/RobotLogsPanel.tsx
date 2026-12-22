import { ArrowLeft, FileText, RefreshCw, ShieldCheck } from "lucide-react";
import type { ClientBotState } from "./CBMemberPages";

export interface WorkerCommandLog {
  id: string;
  kind: string;
  state: string;
  created_at?: string;
  result: null | {
    status: string;
    reason: string;
    detail?: string;
    order: string;
    riskBudget?:number;minimumLotRisk?:number;requestedLotRisk?:number;riskPercent?:number;netProfit?:number;
  };
}

type Props = {
  commands: WorkerCommandLog[];
  account: ClientBotState;
  connected: boolean;
  onRefresh: () => void;
  onBack?: () => void;
};

export function RobotLogsPanel({ commands, account, connected, onRefresh, onBack }: Props) {
  return (
    <div className="space-y-5 cb-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-[#111114] text-zinc-300 transition hover:border-red-500/50 hover:text-white"
              aria-label="Back to robot dashboard"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-red-400">
              Execution &amp; Worker Logs
            </p>
            <h2 className="font-display text-xl font-bold text-white">Trading Logs</h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/15 bg-[#121216] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-red-500/50 hover:text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh logs
        </button>
      </div>

      {/* Worker Command History */}
      <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Worker Decision Log</h3>
            <p className="text-xs text-zinc-400">Recorded MT5 worker evaluations and acknowledgments</p>
          </div>
          <FileText className="h-4 w-4 text-red-400" />
        </div>

        {commands.length > 0 ? (
          <div className="mt-3 max-h-72 overflow-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 pr-3">Kind</th>
                  <th className="py-2.5 pr-3">State</th>
                  <th className="py-2.5 pr-3">Result</th>
                  <th className="py-2.5 text-right">Order</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {commands.slice(0, 15).map((cmd) => (
                  <tr key={cmd.id} className="text-zinc-200">
                    <td className="py-3 pr-3 font-mono font-semibold text-white">{cmd.kind}</td>
                    <td className="py-3 pr-3 uppercase text-zinc-400">{cmd.state}</td>
                    <td className="py-3 pr-3">
                      {cmd.result
                        ? `${cmd.result.status} · ${cmd.result.detail || cmd.result.reason}`
                        : "Waiting for worker acknowledgment"}
                    </td>
                    <td className="py-3 text-right font-mono text-zinc-300">
                      {cmd.result?.order || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-xs text-zinc-400">
            No worker commands recorded yet. No simulated entries or fake fills are shown.
          </p>
        )}
      </section>

      {/* Broker Closed Trade History */}
      <section className="rounded-2xl border border-white/10 bg-[#0e0e12] p-5">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div>
            <h3 className="text-sm font-semibold text-white">Verified Broker History</h3>
            <p className="text-xs text-zinc-400">Closed deals reported directly by your Exness MT5 account</p>
          </div>
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
        </div>

        {connected && account.history.length > 0 ? (
          <div className="mt-3 max-h-72 overflow-auto">
            <table className="w-full min-w-[420px] text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 pr-3">Symbol</th>
                  <th className="py-2.5 pr-3">Side</th>
                  <th className="py-2.5 pr-3">Volume</th>
                  <th className="py-2.5 text-right">Closed P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {account.history.slice(0, 15).map((trade) => (
                  <tr key={trade.ticket}>
                    <td className="py-3 pr-3 font-mono font-semibold text-white">{trade.symbol}</td>
                    <td className="py-3 pr-3 text-zinc-300">{trade.type}</td>
                    <td className="py-3 pr-3 font-mono text-zinc-300">{trade.volume}</td>
                    <td
                      className={`py-3 text-right font-mono font-semibold ${
                        trade.profit > 0
                          ? "text-emerald-400"
                          : trade.profit < 0
                            ? "text-red-400"
                            : "text-zinc-300"
                      }`}
                    >
                      {trade.profit.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}{" "}
                      {account.currency ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-xs text-zinc-400">
            {connected
              ? "No closed deals in the current reporting window."
              : "Connect your Exness MT5 account to view broker-reported deal history."}
          </p>
        )}
      </section>
    </div>
  );
}
