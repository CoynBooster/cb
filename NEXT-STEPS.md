# Next steps — actual status and development order

**Latest owner-requested handoff:** [FINISH-COYN-BOOSTER.md](FINISH-COYN-BOOSTER.md). Read it first for verified connection evidence, current offline/version-mismatch blocker, exact missing work, negative recorded-price results and next-developer instructions. Where older status text conflicts, use its dated evidence carefully and verify the current installed/deployed versions. This is a documentation handoff, not a completed robot.

## Latest scope — staged deterministic scalping research

The owner's latest instruction is **data/backtester → exact strategy library → confluence → demo bot → prop section**, with an approval gate after each stage and **NO AI API key for trade decisions**. See [research/scalping/README.md](research/scalping/README.md) and [Stage 1 evidence](docs/SCALPING-STAGE1-REPORT.md). Older model-driven/universal execution plans below are historical targets, not permission to skip these stages. Keep website, MQ5 and working VPS credentials unchanged. A completed recorded-gold January2023 sample and negative/zero-trade results are in [the actual backtest report](docs/research/recorded-gold-sample/REPORT.md); the multi-year/BTC study remains incomplete. Synthetic unit tests are not profitability evidence. No live trading.

## Latest verification

[docs/RESUMED-VERIFICATION-REPORT.md](docs/RESUMED-VERIFICATION-REPORT.md) records resumed verification of implementation 585c04c: exact remote-source match, both build checks and Security Review PASS, isolated mobile/desktop browser checks and paper workflow rerun. No live/provider/VPS/broker acceptance or main merge is implied. All remaining work is explicitly grouped there.

## Current implementation increment

See [docs/INTEGRATION-IMPLEMENTATION-STATUS.md](docs/INTEGRATION-IMPLEMENTATION-STATUS.md). Added bound-demo Windows password verification path (unconfigured/unverified externally, preserves existing token), configurable exact-provider contextual AI API (no real model credentials/calls), local PDF extraction/draft/approval/evaluation registry, and connected paper runtime (actually run on synthetic data). Earlier statements that no verification code/context ledger/registry exists are historical; universal broker provisioning, website uploads, authenticated real execution and actual VPS/demo/model testing STILL remain unfinished. Do not turn on Start from paper success.

## 1. Repository consolidation first

Correct destination: **CoynBooster/cb → main**. The complete project and these root guides are in existing PR #1; no additional permanent branch is requested. Remote main last checked still contains the initial README. Available publisher can update the PR, but cannot mark it ready, merge or delete branches. Owner action: Ready for review → Merge pull request → Confirm merge; verify main's file list/commit, then optionally Delete branch. A successful push to the PR branch is NOT a merge. Do not overwrite changes if main has moved.

## What works / evidence scope

- Actual website deployed under coynbooster.site/www, Supabase login/session/private admin and source for support/profile controls. Some signed-in user/owner and email acceptance remains external; source implementation does not establish all workflows passed.
- Chart-EA read-only account data path: account-bound free token, hashed storage, demo/account/server payload validation, admin Overview polling; accepted heartbeats observed and owner reported it works. No token rotation or account change was done for cleanup.
- Original deterministic scalping planner and default-dry-run demo adapter have fake-terminal tests; **not integrated into chart EA/website**.
- Full application source, standalone MQ5, database baseline, configuration names, legacy reference and handoff are now in the repository; no separate source ZIP required for the next AI.

## Incomplete — do not conceal

| Area | Missing work |
|---|---|
| Trading execution | Authenticated activation/commands, EA order parser/handling, broker-safe SL/TP/size, durable ack/fill/restart/unknown-outcome reconciliation, position exit/modify engine |
| AI | No active trade provider/model. Need structured PDF strategy extraction/provenance, reviewed rule registry, live feature comparison and validated model/vote/fallback integration |
| Market feed | Current chart heartbeat has account/position/history, not a fresh tick/M1/M5 strategy feed or full broker specs |
| Strategy | M1 breakout/EMA/RSI/ATR research only; M5/trend/pullback/multi-position/BE/trailing/news/session requirements not accepted implementations |
| Account login | Website password/server broker login is NOT implemented. Current EA reports already-logged-in terminal. Do not collect passwords for an unavailable flow |
| HFT / performance | No measured broker latency/throughput, cost-aware historical fill backtest, profitability/accuracy proof or demo trade acceptance |
| Auth/admin | Need signed-in Google top-owner/member/delegated-admin checks, real email signup/recovery, persistence/mutation/maintenance isolation acceptance |
| Legacy schema/data | Old Clerk/Replit records, scanner/billing/certificate data not migrated into new Supabase website. Different legacy source retained deliberately |
| AI usage / payments | Actual request/cost ledger not connected; payments Coming soon, not to be activated in cleanup |
| Infrastructure | No remotely verified Windows startup/recovery, MetaEditor compilation in this environment, private database backup/restore or registrar transfer |

## Exact recommended development order

1. Merge/verify this consolidated source, inspect current actual website deployment, and run repository checks. Correct project is cb-yfyn with root artifacts/coyn-booster; old cb settings are not evidence of a working website.
2. Confirm the existing fresh monitoring snapshot matches terminal using the SAME website UUID/token. Do not reinstall a different controller or rotate token merely to validate state.
3. Choose ONE chart-EA execution architecture continuing the installed transport. Document versioned original entry/exit rules and AI role using AI-TRADING-ENGINE.md/HFT-STRATEGY-REQUIREMENTS.md; preserve all risk gates. Freeze cosmetic redesigns.
4. Add trusted market/specification feed, closed M1/M5 feature engine, durable manual activation and account-bound expiring command lifecycle. Authenticate every state change; no broker execution from unvalidated browser/model JSON.
5. Implement local broker checks/order submission, protective SL/TP and ack/reconciliation. Add restart/duplicate/partial/unknown-fill handling and acknowledged Stop semantics. One controller, no blind timeout retries.
6. Build reviewed PDF extraction/rule registry and optional model evidence/voting/fallback with exact model manifest, limits, provenance and real usage reporting. Models cannot override risk or claim certainty. Dependency order may overlap, but execution stays disarmed until all mandatory gates are met.
7. Compile/version an execution EA on Windows and give ONE grouped beginner-friendly installation/acceptance procedure. Actual demo order must return a real ticket and verified SL/TP/position/history; test disconnect/restart/Stop and adverse paths before unattended activity.
8. Evaluate realistic historical/held-out and extended demo results including costs/drawdown and measured latency; no HFT/profit assertion based on fast charts or unit tests. No real funds without separate explicit authorization.
9. Complete remaining website/auth/owner/support acceptance and any deliberately selected legacy migration. Keep payments dormant, private data/resources intact and member UI simple.

## Consolidation verification

See `docs/CONSOLIDATION-VERIFICATION.md` for current check results and exact remaining main-merge/deployment blockers. Run from workspace root:

```sh
pnpm install --frozen-lockfile
pnpm run test:safety
pnpm run typecheck
pnpm run build
pnpm run test:built-routing
node tests/interactive-preview.mjs
python3 -m unittest discover -s workers/mt5-monitor -v
python3 scripts/repository-audit.py
```

The public-input MQ5 is unchanged and parity-tested; these commands do not compile MQL or place trades. Public docs/config inventories contain names/placeholders only. RLS/role/schema and model settings must be verified on real providers, not invented from file presence.

## One authoritative location, not destructive flattening

Active app is artifacts/coyn-booster. Separate backend, Python research, generated API libraries and developer harness are distinct package roles, not automatically duplicates. 153 byte-identical historical archive files were removed with hashes/mappings; unique older code remains for migration. Nine obsolete archive deploy/lock manifests and six unreferenced asset/metadata files were removed. Approved metallic mark and working public URLs retained. Generated API and MQ5 exports are explicit derived artifacts with tests/provenance, not competing implementations. See docs/ARCHIVE-DEDUPLICATION.json, OBSOLETE-ARCHIVE-CONFIGS.json, UNUSED-ASSETS.json and ASSET-INVENTORY.json.

Do not delete legacy differing code merely to make folders look empty. Remaining isolated repeated UI scaffolds across the developer mockup and real website have separate relative import/package boundaries; centralization requires deliberate package/API testing, not file deletion. Historical docs are secondary to these root guides.

### Hosted build clarification

The consolidated-source Preview on canonical **cb-yfyn** reached READY at commit f594abcc. The unused **cb** project still fails output publishing because it uses the wrong root/static settings (`STATIC_BUILD_NO_OUT_DIR`, expected public). It did compile. Review/retire that redundant integration or deliberately reconfigure it with owner approval; don't change correct source to make a dummy static output. Details and deployment IDs are recorded in docs/CONSOLIDATION-VERIFICATION.md. No project settings were changed here.

### Security-review follow-up supersedes older build-only status

Read docs/SECURITY-REVIEW-REPAIR.md before merge. Real legacy guest-PIN, suspension, provider-destination and paid-accounting issues were found. Member /api/analyze now fails closed (503 after authentication) pending transactional durable metering; Coming soon payments now fail closed server-side pending atomic fulfillment. These are intentional unavailable legacy capabilities, not implemented metering/payments. Built-in provider origins are pinned; custom provider endpoint overrides unavailable until origin-bound credential provisioning exists. Current /api/cb auth/monitoring and installed EA/token unchanged. Legacy testimonial SQL hardened in source; optional external migration NOT applied. Older deployed vulnerabilities do not disappear from past Preview URLs merely on source push. cb project build settings corrected to app root/TanStack/Node24; latest Preview and Security Review still require verification, not bypass.
