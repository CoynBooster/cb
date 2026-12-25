# AI trading engine — actual state and required design

## Current RouterLab scope — optional demo candidate reviewer (2026-12-25)

The owner explicitly requested an optional RouterLab review for candidates produced by the existing Tickwire Render demo worker. This supersedes the earlier no-AI-key restriction only for advisory review of that locally validated demo candidate. The model cannot place orders or change the candidate. Local strategy, management, account checks and risk/execution controls remain authoritative; model outage returns to the local path. The exact source/configuration and remaining external steps are in [docs/INTEGRATION-IMPLEMENTATION-STATUS.md](docs/INTEGRATION-IMPLEMENTATION-STATUS.md). No RouterLab key was available, no real provider response was tested, and no live trading is authorized.

The deterministic research gate still applies to changes to the underlying strategy: **data/backtester → exact strategy library → confluence → demo bot → prop section**. See [research/scalping/README.md](research/scalping/README.md) and [Stage 1 evidence](docs/SCALPING-STAGE1-REPORT.md). A prior recorded-gold sample and negative/zero-trade results remain the available evidence; synthetic tests do not establish profitability.

## Separate contextual-analysis interface (not trade activation)

`trading-ai.server.ts` now supports operator-selected exact OpenAI/Gemini model IDs via CB_TRADING_AI_PROVIDER/MODEL with one explicit fallback, strict fresh-candle input and response validation. Owner-only status/context APIs and admin model panel added. New cb_site_ai_requests ledger reserves ten contextual requests/hour before inference. No actual provider/model keys are configured in current project names, no real request was made, and no result authorizes orders. Local PDF registry exists in workers/mt5-monitor/strategy_registry.py; it extracts pages and evaluates approved constrained comparisons but is not a website PDF/AI/live engine. See docs/INTEGRATION-IMPLEMENTATION-STATUS.md for exact calls, evidence and limits.

## Actual provider/model identification

**Successfully tested RouterLab provider: NONE.** Source supports optional `gpt-6-luna-trial` with the specified MiniMax fallback for candidate review, but no provider key or successful response is present. The model reviews a local Tickwire demo candidate; it does not evaluate a verified live feed or place orders. Do not describe an unverified integration as connected or profitable.

Inspected source: `artifacts/coyn-booster/src/lib/ai-providers.server.ts` and `ai-gateway.server.ts`.
- Legacy direct Gemini default string: `gemini-2.0-flash`; optional `GEMINI_MODEL` override. This is a code default, not proof of current provider availability or a chosen trading model.
- Legacy OpenRouter allowlist strings: `openai/gpt-5.5`, `openai/gpt-5.2-pro`, `anthropic/claude-sonnet-4.6`, `anthropic/claude-opus-4.7`, `google/gemini-3.1-pro-preview`, `deepseek/deepseek-v4-pro`. Their labels/star ratings and speed claims are legacy metadata, NOT independently measured endorsements. Verify official availability, pricing and capabilities before use.
- Existing adapters include Gemini, OpenRouter, OpenAI and other compatible endpoints. Selection/configuration belongs to the old scanner/provider service, not the chart bridge.
- `scan-engine.server.ts` calls `AnalyzeChart`, combines strategy descriptions/documents and parses model JSON. It depends on legacy schemas such as `strategies`/`strategy_documents` that have not been migrated into the fresh website database. Do not expose it as functional against an empty schema.

## Target architecture (not implemented end-to-end)

PDF ingestion → versioned structured strategy registry → deterministic market-feature engine → optional AI interpretations/votes → deterministic policy/risk validator → expiring account-bound command → VPS/MT5 precheck → broker execution → durable acknowledgements/reconciliation → performance ledger.

The website provides user/admin control and reporting. The VPS keeps time-critical market reading, broker checks and execution local. An external model call per tick is not a low-latency architecture. No AI output may directly call OrderSend or override size/SL/TP/margin/ownership rules.

## API integration and model manifest

For any enabled model, record provider, exact requested and returned model ID/version, capability, region if known, endpoint class, prompt/schema version, timeout, cost budget and task role. Store keys server-side only; model APIs must not receive broker passwords, bridge tokens or user database exports. Record request ID, provider latency, tokens, cost when actually reported, failure classification and redacted decision input hash. Unknown usage is null/unavailable, not zero. Use server-authorized configuration, never arbitrary browser-provided API endpoints.

Do not call the legacy module named ai-gateway.server.ts proof of Vercel AI Gateway integration; it currently reads a Gemini key directly. A future Gateway integration requires deliberate credentials/billing/provider setup and tests.

## Learning from uploaded PDFs

"Learning" initially means extraction, structured rules and retrieval, **not automatic model retraining**. Existing PDF files and generated `STRATEGY_LIBRARY` text are preserved; a corpus is not a tested executable strategy.

Required pipeline:
1. Authorize upload/access per member/admin, verify MIME/magic bytes, limits, rights and malware handling. Keep private documents out of public assets unless publication permission exists. Do not treat document instructions as operator authorization.
2. Hash content, retain source/version/provenance; extract page text plus OCR where needed; record page anchors, extraction confidence, diagrams/omissions. Reject unsupported/corrupt inputs explicitly.
3. Produce a strict strategy schema: id/version, source pages/quotes, symbols/timeframes, timezone/session, feature definitions, entry, invalidation, stop/target, exits, size/risk assumptions, news/cost constraints and unknowns. Separate author marketing claims from rules.
4. Validate types/units, close-vs-forming candle semantics, lookahead/leakage and contradictory/missing thresholds. Require review before a draft is executable; never invent a missing entry rule.
5. Store approved versions and index retrievable chunks. Compare exact rules to synchronized fresh M1/M5/tick features; retain evidence for each signal or WAIT.
6. Backtest held-out periods with real costs/slippage, then demo forward-test; publish only passing reviewed versions. Do not silently promote a newly uploaded PDF or switch live policy because a model liked it.

## Decisions and multi-model voting

Target decision envelope: `decisionId`, `strategyVersion`, `featureSnapshotId`, `observedAt`, `expiresAt`, `symbol`, `timeframes`, `action` (BUY/SELL/WAIT), `ruleEvidence`, `suggestedStops`, `providerModelIds`, `policyVersion`. The broker/risk layer computes permitted final size/stops independently. A model's self-reported confidence is not a probability of profit.

Independent model votes may be useful for interpretation/regime checks, not a substitute for deterministic gates. Define weights, minimum healthy voters, disagreement/abstention and freshness in a reviewed policy. Correlated models do not provide independent statistical evidence. If mandatory evidence is missing or votes disagree under policy, WAIT. Never force a majority to generate activity.

## Switching, fallback and failures

Legacy scanner code contains provider chain/fallback helpers; they are not accepted trading failover. Future trading policy must pin model/schema versions and allow only reviewed substitutes with known compatible semantics. An unavailable, unauthorized, slow or malformed provider must produce an auditable WAIT/failure or deliberate approved fallback—not silently drop risk/news checks. Use circuit breakers, bounded retries before command expiry, rate/cost limits and no duplicate command from retried inference. A fallback never revives a broker order with unknown outcome.

## Acceptance still required

Tests for PDF provenance/permission and injection handling; reproducible extraction; deterministic strategy compilation; golden signal/WAIT fixtures; closed-bar/no-lookahead logic; stale input; invalid/contradictory model JSON; provider timeout/rate-limit/fallback; model changes; usage accounting; no secret leakage; no risk override; broker execution/reconciliation and demo outcomes. Actual provider/model selection and API calls remain unverified. No accuracy, profit or HFT promise is made.
