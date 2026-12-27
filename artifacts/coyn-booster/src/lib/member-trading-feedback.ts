/** Never forward internal ledger/provider errors into the member workspace. */
export function memberTradingFeedback(code?: string): string {
  if (["EXECUTION_REVIEW_REQUIRED", "KILL_SWITCH_ACTIVE"].includes(code || "")) {
    return "Trading is paused while a previous request is reviewed. Your account remains saved.";
  }
  if (code === "EXPOSURE_OPEN") return "An existing position or pending order needs attention before restarting.";
  if (code === "SESSION_RUNNING") return "The bot is already running. Refresh its status before trying again.";
  if (code === "EXECUTOR_NOT_ACCEPTED") return "Trading is not ready for this account. Check its connection or contact support.";
  return "The request was not confirmed. Refresh the account status or contact support before retrying.";
}
