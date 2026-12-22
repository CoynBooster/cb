/** Browser-only validation for the explicit password-verification action.
 * Refreshing a saved terminal must never be presented as password authentication.
 * Does not retain inputs or access storage; API independently repeats validation.
 */
export function passwordConnectionIntent(input: {
  configured: boolean; broker: string; login: string; password: string; server: string; symbol: string;
  binding?: { account_number: string; server: string; symbol: string } | null;
}) {
  if (!input.configured) throw new Error("Password verification is not available on this deployment. Your existing worker connection is unchanged; entering a password cannot provision another terminal.");
  const broker = input.broker.toLowerCase();
  if (!["exness", "deriv", "other"].includes(broker)) throw new Error("This broker is not supported by the configured verification service. No account was switched.");
  const accountId = input.login.trim(), server = input.server.trim(), symbol = input.symbol.trim();
  if (!/^[0-9]{1,20}$/.test(accountId) || server.length < 2 || server.length > 128 || !/^[A-Za-z0-9][A-Za-z0-9._#!+\-]{0,31}$/.test(symbol)) {
    throw new Error("Enter a valid login, exact server and exact broker symbol.");
  }
  if (!input.password.trim() || input.password.length > 128) throw new Error("MT5 password is required for account verification.");
  if (!input.binding || input.binding.account_number !== accountId || input.binding.server !== server || input.binding.symbol !== symbol) {
    throw new Error("These details do not match your assigned verification account. A different account needs its own isolated terminal assignment; your current worker has not been switched.");
  }
  return { broker: broker as "exness" | "deriv" | "other", accountId, password: input.password, server, symbol, accountMode: "demo" as const };
}
