# GitHub Copilot instructions

Before making trading, certificate, or Admin safety changes:

1. Read [`AGENTS.md`](../AGENTS.md) and follow its repository boundaries.
2. Read [`docs/OWNER-REQUESTED-TRADING-HANDOFF.md`](../docs/OWNER-REQUESTED-TRADING-HANDOFF.md) for the current owner requirements, staged gates, known close paths, and certificate/admin issues.
3. Verify current GitHub pull-request state and the Replit task-panel blockers. The tracked handoff is portable context, not proof that an old task or PR is still active.
4. Preserve demo-only authorization, broker/risk checks, stops, emergency stop and unknown-outcome protections. Never enable real-money trading or promise zero-latency fills or profits.
5. Treat the old HFT files as operating-style references only. Use market execution; do not copy the pending-stop straddle, order chasing, or pyramiding rules.

Do not merge or deploy without the owner's authorization. Report what was tested and what still requires broker/demo verification.
