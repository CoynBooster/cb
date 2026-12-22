/** Member copy must not echo backend diagnostics, host paths, command IDs,
 * broker history reconciliation internals or raw exceptions. Never says running
 * when an operation is blocked. Server authorization/gates remain authoritative.
 */
export function memberBotNotice(input: { running?: boolean; unavailable?: boolean; online?: boolean; blocked?: boolean; compatible?: boolean; armed?: boolean; sessionState?: string; positionOpen?: boolean }) {
  if (input.unavailable) return "Account status is temporarily unavailable. Please try again.";
  if (input.blocked) return "Trading is paused pending an account review. Please contact support.";
  if (!input.online) return "Account connection unavailable. Trading is stopped.";
  if (!input.compatible || !input.armed) return "Trading is not ready for this account. Please contact support.";
  if (input.running && input.positionOpen) return "Position open. Monitoring its protected exit before the next setup.";
  if (input.running) return "Session active. Waiting for a qualifying setup.";
  if (input.sessionState === "blocked") return "Session paused after an account check. Please review it with support before restarting.";
  if (input.sessionState === "connection_lost") return "Connection restored. The previous session stopped; a new Start is required.";
  return "Account connected. Ready to request a trading session.";
}
