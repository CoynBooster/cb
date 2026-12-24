# GitHub Copilot instructions

Before making trading, webhook, certificate, or Admin safety changes:

1. Read [`replit.md`](../replit.md), [`AGENTS.md`](../AGENTS.md), [`START-HERE.md`](../START-HERE.md), [`NEXT-STEPS.md`](../NEXT-STEPS.md), [`FINISH-COYN-BOOSTER.md`](../FINISH-COYN-BOOSTER.md), and [`HFT-STRATEGY-REQUIREMENTS.md`](../HFT-STRATEGY-REQUIREMENTS.md).
2. Read [`docs/OWNER-REQUESTED-TRADING-HANDOFF.md`](../docs/OWNER-REQUESTED-TRADING-HANDOFF.md) for the owner's exact current requests and work order, including market execution, dollar-based management, Admin safety controls, webhook diagnosis, certificates, and the legacy-reference warning.
3. Verify current GitHub pull-request state, deployment/version status, and authorized scope. The tracked handoff is context, not proof that old task or PR states are still active.
4. Do not ask the owner to repeat requirements already recorded in the handoff or re-enter credentials. Inspect the current source and report the real blocker.
5. Preserve demo-only authorization, broker/risk checks, mandatory stops, emergency controls, and unknown-outcome protections. Never enable real-money or multi-member execution without explicit authorization, or promise zero-latency fills or profits.
6. Treat the legacy HFT files as style/order-management references, not strategy instructions. Use market execution; do not copy their pending-stop straddle, order chasing, pyramid entries, or profit claims.

Run relevant tests, make a focused pull request, and report what still needs external broker/demo verification. Do not merge or deploy without the owner's authorization.
