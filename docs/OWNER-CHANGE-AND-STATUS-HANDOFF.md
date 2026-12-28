# Coyn Booster: recent work and current status

This handoff summarizes the recent requested changes as of December 28, 2026. It is not a claim that the trading bot is complete or profitable.

## What was changed

- Added optional RouterLab trial model configuration and an OpenRouter free-model option to the AI selection. Configuring or selecting a model does not prove that the provider answered or that AI decisions were made.
- Changed workspace loading and polling to reduce blocking and overlapping requests, and made Tickwire verification errors clearer. A later change avoids repeating two database schema setup operations on every workspace refresh.
- Added a server-side, read-only FXAPIS account readiness check. When FXAPIS is selected, the existing Tickwire execution path is disabled in that deployment. No FXAPIS orders, modifications, or closes are implemented.
- Removed the orange FXAPIS readiness panel from the workspace at the owner's request. The blue read-only warning remains, the readiness API remains available, and no trading safeguards were removed.

## What is not finished

- The owner reported that the bot is not trading. The FXAPIS integration cannot submit trades, even if its account is online or its key has trading permissions. There is no verified FXAPIS order or AI response in the evidence available for this handoff.
- The account was reported as ZAR. Existing Tickwire USD break-even rules block new entries for a non-USD account. Other USD-denominated trading limits also need a verified account-currency treatment before they can safely be used with ZAR; do not assume one ZAR equals one USD.
- A safe FXAPIS execution implementation would need verified demo identity, exact symbol and instrument specifications, fresh broker data, risk and SL/TP checks, durable idempotency, reconciliation of uncertain orders, and controlled demo testing of orders and position management. It is not enough to remove a warning.
- Prior Tickwire connectivity was intermittent. A running or connected indicator is not evidence that an order was submitted or filled. Check any previous sessions, pending orders, and open positions independently in MT5; changing provider does not close or reconcile them.
- Performance changes remove identifiable work, but production latency and a Render deployment of the latest changes were not verified in this environment. No instant-loading or execution-speed guarantee is made.

Do not put API keys, credentials, or account exports in this file. For the existing read-only setup and technical limitations, see [FXAPIS-READINESS.md](FXAPIS-READINESS.md).
