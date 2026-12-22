/** Safe diagnostics only. Does NOT reconcile, clear, retry or authorize an order. */
export type ExecutionBlock = {
  code: "MAINTENANCE" | "PENDING_INSTRUCTION" | "UNCERTAIN_EXECUTION" | "ONE_SHOT_COMPLETE";
  message: string;
  commandId?: string;
  order?: string;
  deal?: string;
};
export type BlockingCommand = {
  id?: string; state: string;
  result?: { status?: string; order?: string; deal?: string } | null;
};
export function executionBlock(maintenance: boolean, command?: BlockingCommand): ExecutionBlock | null {
  if (maintenance) return { code: "MAINTENANCE", message: "Website maintenance is active. An administrator must review that setting; no new trading session was started." };
  if (!command) return null;
  const common = { commandId: command.id, order: command.result?.order || undefined, deal: command.result?.deal || undefined };
  if (command.result?.status === "UNKNOWN") return { ...common, code: "UNCERTAIN_EXECUTION", message: "A previous execution has an uncertain result. Compare its order/deal with MT5 before any retry. Stop or reconnect cannot clear this safety lock." };
  if (command.result?.status === "ACKNOWLEDGED") return { ...common, code: "ONE_SHOT_COMPLETE", message: "A previous demo order was acknowledged. Verify its closure against MT5 history before starting a new session. Use the closed-trade check below; do not delete its journal or replace keys." };
  if (command.state === "queued" || command.state === "delivered") return { ...common, code: "PENDING_INSTRUCTION", message: command.state === "delivered"
    ? "A previous instruction was delivered but its result is not recorded. Keep the worker running and check MT5. Do not submit a duplicate or delete its journal."
    : "A previous instruction is queued. Wait for its result, or use Stop to cancel instructions not yet delivered. This does not close existing positions." };
  return null;
}

export const blockingCommandSql = `SELECT id,state,result FROM public.cb_vps_commands WHERE user_id=$1 AND (state IN ('queued','delivered') OR (result->>'status'='UNKNOWN' OR (result->>'status'='ACKNOWLEDGED' AND coalesce(result->>'lifecycle','')!='CLOSED'))) ORDER BY CASE WHEN result->>'status'='UNKNOWN' THEN 0 WHEN state='delivered' THEN 1 WHEN state='queued' THEN 2 ELSE 3 END,created_at DESC LIMIT 1`;
