/** Payments remain Coming soon. No non-atomic fulfillment or entitlement grants.
 * Before enabling: transactional claim + unique payment-bound entitlement,
 * verified amount/currency/customer and retry-safe commit/refund recovery.
 * Historical implementation is retained in Git history, not an executable fallback.
 */
export async function activateSubscriptionFromReference(_reference: string): Promise<{ ok: boolean; message: string }> {
  return { ok: false, message: "Payments are unavailable until atomic fulfillment is implemented." };
}
