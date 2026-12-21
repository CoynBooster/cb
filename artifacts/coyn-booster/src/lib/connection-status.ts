export type MonitoringStatus = { connected?: boolean; bridgeLive?: boolean; monitoringConfigured?: boolean; lastReportAt?: string | null };
export function connectionFeedback(state: MonitoringStatus): string {
  const reportedAt = state.lastReportAt ? new Date(state.lastReportAt) : null;
  const time = reportedAt && Number.isFinite(reportedAt.getTime()) ? ` Last report: ${reportedAt.toLocaleString()}.` : "";
  if (state.connected === true && state.bridgeLive === true) return `Monitoring connected. Account reports are arriving.${time} Trading is not enabled.`;
  if (state.monitoringConfigured) return `Account setup saved; no fresh MT5 report yet.${time} Keep MT5 open. Your saved token has not been changed.`;
  return "No account reports yet. An administrator must complete connection setup. No password or token was changed.";
}
