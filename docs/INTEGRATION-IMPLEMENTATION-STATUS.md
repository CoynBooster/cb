# Universal trading request — implemented increments and exact limits

## Workspace responsiveness and OpenRouter free model

The workspace shell renders while its real account state loads. OpenRouter pricing refreshes in the background; prices remain unavailable until retrieved. Broker dashboard reads and the startup broker/symbol checks run in parallel, but Start still waits for fresh broker, symbol and risk verification and may be delayed by the host or provider.

Workspace polling does not start another background refresh while the previous one is pending. Demo-account verification reports connection failures, rejected credentials or permissions, missing accounts, rate limits, and other HTTP failures separately without displaying provider response bodies. The account card can show cached account data even when a fresh verification fails; it is not proof the terminal is currently reachable.

The model picker includes `google/gemma-4-31b-it:free`. Add `OPENROUTER_API_KEY` privately in Render, then select the model in the workspace; it is not selected automatically. OpenRouter free availability and limits can change, and a configured key or model choice does not prove a successful provider response. AI and broker failures remain fail-closed.

## Workspace AI Brain — RouterLab GPT trial

The workspace AI Brain supports the separate `gpt-6-luna-trial` RouterLab model when explicitly selected. It uses `ROUTERLAB_API_KEY` and the fixed `https://api.routerlab.ch/v1` gateway, not the OpenRouter key. Stop the demo bot, select GPT 6 Luna on the Models step, save, then manually start when ready. Model selection is not automatic and the key being configured does not prove a live response. Failed, malformed, mismatched-model or unavailable responses produce WAIT. Existing broker identity, execution and risk gates still apply.

The AI Brain's provider-reported spend totals can be incomplete if the provider omits cost data; configure spending limits directly with RouterLab. The older optional RouterLab candidate-review settings below are separate and do not select the workspace AI Brain model. No live RouterLab response or broker execution has been verified by this change.

## Current addendum — RouterLab candidate review (2026-12-25)

The owner supplied an optional hybrid-analysis requirement. The existing Tickwire Render worker now keeps its local strategy and risk checks as the authority, then sends only a candidate that has already passed those checks to a server-side RouterLab reviewer. A valid APPROVE permits the unchanged local order path to continue; REJECT/UNCERTAIN skips that candidate. Disabled, missing-key, invalid, timed-out, quota-limited, or provider-failed cases use the existing local strategy. Position management runs before candidate review and remains local. RouterLab never submits orders, edits size/SL/TP, or overrides broker/risk validation.

The integration uses the owner-specified `https://api.routerlab.ch/v1/chat/completions`, `gpt-6-luna-trial`, and `minimax-m3.1-flash-trial`, requires the returned model ID to match exactly, requires strict `{decision, confidence, reason, expiry_seconds}` JSON, caps AI call time at 20 seconds and tokens at 512, deduplicates a setup by account/candidate hash, and defaults to a maximum of ten provider calls per hour (two calls reserved per candidate). The fallback model is attempted after eligible primary errors or invalid replies, not after quota exhaustion or rejected credentials. The owner can disable AI with `AI_ENABLED=false`; no API request is made in Autonomous Mode.

The complete server-built prompt includes closed M1/M5/M15 OHLC, current bid/ask/spread and quote source/time, local direction/setup/momentum, deterministic liquidity/sweep and structure proxies, available M5 supply/demand zones, SL/TP/R:R, open positions and account/margin/risk values. Missing commission, weekly baseline, and exchange-wide order-book/news data are explicitly marked unknown rather than guessed. Only a hashed candidate ID and response/usage metadata are retained in the server-only review ledger; snapshots and secrets are not persisted there. Estimated cost remains **not reported** unless RouterLab supplies cost or operator-set per-million input/output rates allow an estimate.

Admin > AI shows Autonomous Mode, Hybrid AI Mode, or AI Temporarily Unavailable, recent decisions and actual usage metadata. A configured key does not count as a verified connection: the UI reports verification only after a recent valid provider response.

Render must be configured privately with `AI_PROVIDER=routerlab`, `AI_ENABLED=true`, `ROUTERLAB_API_KEY`, `ROUTERLAB_BASE_URL=https://api.routerlab.ch/v1`, `ROUTERLAB_MODEL=gpt-6-luna-trial`, `ROUTERLAB_FALLBACK_MODEL=minimax-m3.1-flash-trial`, `AI_MAX_TOKENS=512`, and `AI_TIMEOUT_SECONDS=20`. The RouterLab key was not available to this implementation, and no live provider request or model was tested. Mocked tests can verify behavior but do not establish external model availability, cost, trading quality, broker acceptance, or profitability. Demo-only scope remains; no live trading is authorized.

## Final verification follow-up

Read [RESUMED-VERIFICATION-REPORT.md](RESUMED-VERIFICATION-REPORT.md) for exact-head GitHub/source comparisons, passing automatic builds/security review, mobile/desktop isolated browser results, rerun synthetic workflow and all remaining external/development blockers. Completing verification/handoff does NOT mean completing universal trading.

## Architecture inspected

- Active frontend/API: TanStack Start/React/Nitro in artifacts/coyn-booster. `/api/cb/*` goes to site-api.server.ts with Supabase sessions/roles; Postgres stores support/settings/delegation/account-bound monitor hash/snapshots.
- Existing installed chart MQ5 `mt5/CB_MT5_Monitor.mq5` sends HTTPS token heartbeats directly to Vercel. It is NOT talking to a Windows Python worker. It reports current terminal balances/positions/history; no ticks/candles/commands/orders. Existing SHA/token remain unchanged.
- Separate Express/Clerk backend in artifacts/api-server preserves Exness Open API/MetaApi/Deriv integrations. Its identity/schema is not automatically compatible with new website. Exness API key/signed requests are separate from MT5 broker login and cannot be assumed to control any MT5 account. No Exness integration code changed here.
- Windows Python worker was a monitoring-only loopback HTTP service with one child process per manually provisioned terminal mapping. It was not installed/reachable by this agent. This update adds a separate bound DEMO password verification operation, not full execution or arbitrary terminal provisioning.
- Original M1 breakout/EMA9/21/RSI14/ATR research planner and demo adapter existed independently. The adapter defaults dry-run and has persistent uncertain-intent locks. New paper_runtime connects those components only to an explicit fake broker, never to real terminal orders.
- Legacy scanner/provider/PDF corpus exists but member paid scanning was disabled after security review until atomic metering. No live trade model was connected. New contextual interface below does not re-enable that unsafe path.

## 1. Bound password verification: implemented, externally unverified

Active website GET `/api/cb/client/connection-options` advertises capability only to verified admins when a fixed HTTPS Windows origin/shared credential is configured. POST `/api/cb/client/connect` validates input/real-mode rejection, resolves current user's saved account/server/symbol binding and holds its row lock during verification. Binding mismatch is rejected. No raw token is loaded/replaced; passwords never stored in DB/cache/logs. Password exists only transiently for the HTTPS request and terminal initialization. Keeping a password in memory temporarily is NOT a claim of persistent encrypted credential vault implementation.

`broker-verification.server.ts` sends to fixed operator-configured Windows `/verify` with X-CB-Worker-Secret, no redirects and bounded timeout/reply. It verifies returned demo/account/server/currency/symbol/contract schema and returns permissions, leverage, exact symbols, point/tick value, min/max/step, stops/freeze and spread. Broker labels are separate from actual account/server identity. Broker selection expansion is not a verified catalog or proof of Deriv/other compatibility. UI currently offers Exness-first personal demo verification, only after server capability is configured; no fake working password form when service absent.

Windows `worker.py` `/verify` requires explicit personal demo binding and a **separate provisioned portable terminal** under `MT5_VERIFICATION_TERMINALS_JSON`, disjoint from active monitoring paths. That prevents a wrong password attempt from switching/logging out the user's already-reporting terminal. It starts a dedicated verification process, initializes exact login/password/server, verifies actual demo identity, gathers account/specs and shuts down connector. Never generates or consumes the existing chart token. It does not store credentials, start a second heartbeat loop or send an order. A real terminal can cache credentials: OS identities/ACLs/BitLocker/provider access and terminal settings still need an administrator to protect them; code's no-password-file policy is not a guarantee of OS-level secret erasure.

Current Vercel variable NAME/target inspection found **no MT5_VPS_BRIDGE_URL or MT5_VPS_BRIDGE_SECRET** in cb-yfyn project settings. It is not configured or externally tested. Existing chart monitoring should continue without them. No remote VPS login/firewall change was performed.

## 2. Explicit provider/model contextual AI: implemented interface, no real call

New operator settings:

```dotenv
CB_TRADING_AI_PROVIDER=openai
CB_TRADING_AI_MODEL=YOUR_EXACT_SUPPORTED_MODEL_ID
OPENAI_API_KEY=ENTER_PRIVATELY_AT_PROVIDER_HOST
# Alternative primary provider: gemini + GEMINI_API_KEY
# Optional separately configured fallback, never silently selected:
CB_TRADING_AI_FALLBACK_PROVIDER=gemini
CB_TRADING_AI_FALLBACK_MODEL=YOUR_EXACT_SUPPORTED_FALLBACK_ID
GEMINI_API_KEY=ENTER_PRIVATELY_AT_PROVIDER_HOST
```

Status GET `/api/cb/owner/trading-ai` returns exact provider/model/fixed endpoint/fallback (no secret), execution disabled and recent current-owner contextual request records. Admin AI usage tab shows it. Provider connection is NOT declared verified from a present key. Current project variable names showed **none of these CB_TRADING_AI_* / OPENAI_API_KEY / GEMINI_API_KEY settings**, so actual selected trade provider/model remains **NONE**, no successful inference claimed. Existing Replit localhost/dummy AI settings are not substituted.

POST `/api/cb/owner/trading-ai/context`: owner-authorized, validates 30–120 fresh closed/aligned chronological M1/M5 bars and symbol/strategy label. Calls one fixed HTTPS OpenAI or Gemini compatible endpoint with exact configured model; no custom origin/key forwarding, no redirects, bounded timeout, strict BUY/SELL/WAIT/reason/confluences/invalidation JSON, returned model ID and usage if reported. One explicit fallback can be attempted on failure. Invalid/failed providers return WAIT or a clear configuration failure; no provider error body echoed. Never computes or authorizes an order, accepts a lot or trusts a strategy label as proof of approved rules. Supplied candles are explicitly **not independently verified broker data**.

New server-only table `cb_site_ai_requests` durably reserves at most ten requests per hour/admin under a transaction advisory lock before inference. Failures/timeouts still consume reservations because billing may have happened; one fallback may incur a second provider call. Response records store decision/requested+returned model/attempt durations/tokens when known; cost/reconciliation ledger and fixed global spend limits are not implemented. No secrets/candles/password are written to this table. Website schema SQL baseline updated and parity-tested, **not manually applied to hosted DB**. Actual deployment runtime can lazily initialize schema only through existing authorized server role; do not claim database changes are already verified.

## 3. PDF knowledge registry: actual local extraction/approval/evaluation

`workers/mt5-monitor/strategy_registry.py` uses private local SQLite and optional pypdf/fonttools dependencies. `import_strategy_pdf.py` indexes local PDF page text/hash/provenance; bounded file/pages/extracted text, no network/shell/eval. `draft` validates a constrained comparison-rule schema with source pages/evidence; `approve(reviewed=True)` binds exact JSON hash; edits create unapproved versions. `evaluate` checks owner, version/hash, timeframe/freshness and finite features before returning BUY/SELL/WAIT plus evidence, always orderAuthorized=false. No arbitrary Python/SQL/model-generated executable expression.

This is NOT a completed website upload/editor/backtest UI or model extraction service. Extraction cannot reliably read scanned diagrams/equations; no OCR or automated interpretation/verification claim. `add_text_pages` is an internal trusted-source interface, not a public upload/auth endpoint. Local owner parameter is NOT sufficient remote authentication. Review/provenance can be asserted by a local trusted operator; independent truth of a cited rule is not cryptographically established.

Reproducible local use after optional dependency installation (not needed for monitoring EA):

```powershell
# In a private development environment, not a required daily member operation:
python -m pip install -r workers/mt5-monitor/requirements-research.txt
python workers/mt5-monitor/import_strategy_pdf.py docs/research/hft/pdfs/884798568-High-Freq-Trader.pdf --database PRIVATE_LOCAL_PATH/strategies.sqlite --owner YOUR_LOCAL_TEST_OWNER
```

Unit tests exercise draft/approval/mutation/isolation/staleness and actual text extraction from that supplied PDF. This does not train a model, prove profitability or wire registry into a live trading engine. Website upload, AI structured extraction with page evidence, human editor, held-out backtesting and activation remain required.

## 4. Connected paper workflow — actually executed, entirely synthetic

Run anywhere Python is available, no broker/model/credential dependency:

```sh
python3 workers/mt5-monitor/run_paper_workflow.py --out /tmp/paper-workflow-report.json
```

It connects `analyze_m1` + complete closed M5 aggregation/trend + original risk/cost planner + DemoOrderAdapter to an explicit **PaperTerminal fake broker**. Workflow: disarmed rejection → manual paper Start → validated synthetic signal and protective plan → fake broker acknowledgement → repeat-position rejection → generated target-reaching quote → synthetic TP close → Stop. Records SQLite lifecycle, balances/positions/journal and restarts disarmed. Daily/weekly equity anchors, drawdown/loss streak/cooldown/one-position gates and stale/news/session rejection are exercised. Unknown/partial/submitting intents block restart; cross-ledger crash mismatch blocks rather than losing exposure silently. Multiple MOCK profiles have separate local ledgers/owner checks; this is NOT multi-tenant broker/OS isolation.

`docs/evidence/SYNTHETIC-PAPER-WORKFLOW.json` is the **actual output from this run**, with intentionally invented input/fill prices. All contract values, balances, position tickets and P&L in it are synthetic. The demonstrator deliberately generates a quote above TP to exercise closure. That profit is NOT a strategy backtest or real result and has zero evidentiary value for profitability. Local analysis/validation CPU timings are measured on sandbox synthetic input, **not network/AI/MT5/broker latency**. Real orders=0, AI calls=0; brokerExecutionLatencyMs=null. Sell/SL-gap tests demonstrate losses and that slippage/gaps can exceed planned risk. Sessions/news are explicit synthetic booleans, not reliable calendar integration. Local mark() calls drive simulated management; no unattended scheduler or website paper controls are installed.

## Tests and untouched boundaries

Final local run: **80 TypeScript tests and 52 Python tests PASS** (including real PDF extraction with optional tooling), full workspace build/typechecks and built-server route checks PASS after implementation. Further exact head/browser/check results on PR. New test count is not broker acceptance. Re-run optional pypdf tests with installed research dependencies; default suite may explicitly skip extraction if unavailable.

Current monitor MQ5 SHA256 abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1 unchanged. No real account activation, token rotation, provider-key creation, Exness Open API modification, OS installation, broker trade, secret value inspection, production promotion or main merge. No actual model selected or used. Existing historical HFT/tester docs remain in repo; updated status here supersedes earlier 'password verification entirely unimplemented' statements, not their caution about external acceptance.

## What the owner or an authorized Windows administrator still must do

1. **Merge existing PR #1 into main** after current checks pass; tools here cannot merge. All code is on the PR branch, main last observed still initial README. Don't delete source branch before merge. Verify resulting production build separately.
2. Keep the existing chart EA/token running. To test new password verification, provision a separate portable demo terminal and install updated worker on Windows. Enter the SAME Supabase owner UUID (not a Clerk ID) in personal config, exact bound demo login/server, distinct verification paths, HTTPS reverse proxy and private shared worker secret. Restrict RDP/source IPs and never expose loopback worker/DB ports publicly. Configure worker URL/secret directly in host environment; do not paste values in chat. This session cannot remotely perform those actions or demonstrate the desktop.
3. Configure owner-controlled AI provider/model/credential directly in host settings if contextual testing is desired. Test a bounded supplied-candle analysis and inspect returned model; this is not yet broker-feed inference. No AI account or API key is supplied by the coding agent.
4. Complete live execution development BEFORE enabling any order-capable EA/controller: authenticated account-bound durable command ledger, local demo order/close/modify, trusted market/specs/session/news/risk state, protective SL/TP/reconciliation, remote Stop acknowledgement and acceptance under restart/timeouts. Do not plug arbitrary web/model JSON into the isolated Python adapter.
5. Universal broker account provisioning, encrypted persistent credential vault, multiple terminal/OS trust boundaries, Deriv/other broker acceptance, live M1/M5/model integration, break-even/trailing and actual performance evidence remain unfinished. Exness password verification itself is not externally tested. No real-money permission exists.

This request is PARTIALLY implemented, not complete. No statement here changes that truth just because local tests or a Vercel build passes.
