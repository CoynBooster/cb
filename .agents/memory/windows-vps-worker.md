---
name: Current MT5 connection scope
description: The owner excludes the Windows VPS and wants the existing MT5-to-website connection preserved.
---

- The owner says not to use the Windows VPS and to use the MT5 connection that currently works instead.
  - **Why:** This is the owner's latest hosting and execution scope.
  - **How to apply:** Do not deploy, update, or request data from the VPS. Preserve the current MT5-to-website route and verify its actual capabilities before building on it.
- The current chart-monitor path is read-only telemetry: it reports account snapshots, open positions, and closed-trade history, but does not provide historical bid/ask ticks, send commands, or place orders.
  - **Why:** The current source validates only those telemetry fields; separate research and Tickwire prototypes do not prove that market-history service is active.
  - **How to apply:** Keep the monitor unchanged. Do not claim it supplies multi-year test data or live execution; confirm any provider-backed history feed independently.
- A Windows worker installation existed historically and must not be deleted or reset without a separate request, but it is out of the current plan.
  - **Why:** The owner has excluded VPS use without asking to erase its saved state.
  - **How to apply:** Leave it untouched and do not depend on it unless the owner changes scope.
- The owner confirmed XAUUSD round-trip commission is $7 per lot. Do not apply that fee to BTC or historical years without evidence.
- Keep deterministic trade-decision requirements, no external AI API key, and demo-only safeguards. The recorded Gold sample lost money; do not describe it as profitable.
