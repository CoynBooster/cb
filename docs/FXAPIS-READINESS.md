# Temporary FXAPIS readiness (read-only)

This is **not a trading-provider implementation**. Selecting FXAPIS disables the existing Tickwire execution path in the newly deployed process, including Start, acceptance trades, closes and worker cycles; it does not place or manage FXAPIS orders. Manage open positions directly in MT5. Before switching, stop the Tickwire bot and resolve its open positions, pending orders and uncertain intents; changing providers does not close or reconcile them. A prior Render instance may still run during deployment or on another service: confirm it is stopped separately. A saved running session does not prove a worker is running or stopped. Do not remove the old ledger or credentials.

Set these Render environment variables on the server:

```
CB_TRADING_PROVIDER=fxapis
FXAPIS_ACCOUNT_ID=4b1071a9-2f4c-47b4-a4b7-7f9284efe5a5
FXAPIS_EXPECTED_LOGIN=486547667
FXAPIS_EXPECTED_SERVER=Exness-MT5Trial10
FXAPIS_SYMBOL=XAUUSDm
FXAPIS_KEY=<enter privately in Render>
```

Do not put the key in browser code, Git or chat. A test label does not guarantee that a key with trading scopes cannot trade. If the provider allows it, use a separate key limited to account reads for this readiness check. Existing website authentication settings remain unchanged. The workspace readiness panel was removed at the owner's request; the signed-in top owner can still make an authenticated `GET /api/cb/owner/fxapis-readiness` using their normal website bearer session. It checks the fixed account detail and status endpoints only, requires the exact pinned identity and `environment: "demo"`, and always reports `executionReady: false`. `ok: true` means those reads succeeded, not that status is `ready`, the symbol is tradable, the broker independently attested demo status, or a trade can be made. An offline or incomplete account can report another state. Neither the FXAPIS key nor raw provider responses are returned.

The owner's Tickwire screenshot reported 499.82 ZAR and “USD break-even is unsupported for ZAR account currency.” That blocks new entries; the session being marked Live and showing zero positions does not mean an order was attempted. Blocked candidates do not reach AI analysis. The FXAPIS check shows provider-reported account currency and its USD break-even blocker, or reports it unavailable; the currency's freshness and whether it matches the screenshot are not independently established. Even a USD response does not enable execution. No currency conversion or USD assumption bypasses the policy.

The API does not warm accounts, onboard accounts, obtain market data, or validate trading permissions. Provider access and the account's actual state have not been tested with the owner's key. Provider-reported demo identity is not independent broker verification. Safe trading still requires verified broker identity, exact symbol and instrument specifications, fresh figures and positions, market data, margin/risk/SL/TP checks, durable idempotency, unknown-order reconciliation and a controlled demo acceptance path for open, modify and close. Existing Tickwire acceptance does not transfer to FXAPIS. No FXAPIS order or close is enabled.

To revert, explicitly stop and inspect the old session and unresolved intents first, then set `CB_TRADING_PROVIDER=tickwire` (or remove it) and redeploy. This restores the existing Tickwire gates, not automatic broker acceptance. Other selector values fail closed for Tickwire execution.

Reference: [FXAPIS API reference](https://docs.fxapis.com/api-reference), [account fields](https://docs.fxapis.com/api-reference/accounts/move-an-account-to-another-server), and [FXAPIS TypeScript SDK](https://github.com/FXapis/fxapis-typescript).
