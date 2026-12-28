# Coyn Booster — Build Status, Handoff & Continuation Guide

**Branch:** `feat/coyn-core-flow-and-cleanup` (review branch → PR to `main`)
**Deployment owner uses:** Render (`https://cb-3gcb.onrender.com`), Supabase connected.
**Protected folder:** `.migration-backup` — **never opened, read, modified, or used** at any point. Keep it that way.
**Safety invariants (do not remove without explicit owner decision + risk review):**
- **Demo accounts only.** Backend pin requires MT5 + `ACCOUNT_TRADE_MODE_DEMO` + exact login + exact server. Real-money MT5 accounts are rejected server-side before deploy/select.
- Never invent trades, P/L, win rate, model prices, or test results. Show `—` or `pricing unavailable` when real data is missing.
- Never expose API keys in browser code, logs, screenshots, or GitHub commits. Secrets live in server env vars only.
- Never use TeraFX name/logo/colors, `"Gemini Hydrogen Super"` naming, or copied `$75/$150/$300/$350` prices. No fake checkout.
- Losses display in black text on a light label (`.cb-loss-pill`). BUY = blue, SELL = violet.

---

## 1. What is DONE on this branch

### Stage 1 — Audit & fixes
- Full workspace `pnpm run typecheck` passes.
- `pnpm run test:safety` passes **286 / 286** (includes new `tests/workspace-flow.test.ts`).
- Production build (`pnpm run build:production`) passes; `tests/built-routing.mjs` and `tests/interactive-preview.mjs` pass.
- Favicon, touch icons, 192/512 icons and social link-preview card regenerated as crisp blue Coyn Booster brand assets (`scripts/brand-assets.base64.json` + `scripts/restore-brand-assets.mjs`, wired into `build` so Render builds always restore exact binary files).

### Stage 2 — Core bot flow & branding
- New `BotFlowWorkspace` (`src/components/cb/BotFlowWorkspace.tsx`) mounted on `/home`:
  1. Choose AI models: 5 allowlisted models with provider marks, exact model IDs, role guidance labeled as guidance (not proven ability), Primary + optional Reviewers (reviewers not called on every tick), selected count, real OpenRouter per-token pricing or `"pricing unavailable"`, Continue disabled until ≥1 model selected.
  2. Connect broker account: broker logo/name, account holder/name, account number with eye hide/show, server, balance, equity, free margin, currency + flag. Saved Tickwire accounts list with Connect. Demo accounts only enforced on server before switching.
  3. Symbol verify: quick chips `XAUUSD`, `BTCUSD` first (owner's gold + Bitcoin priority), plus `FX Vol 20`, `FlipX 1`, `FlipX 2`; typing + **Verify** checks exact broker symbol list + spec + fresh quote. Never substitutes silently — non-exact matches (e.g. `XAUUSDm` for `XAUUSD`) require explicit radio pick + Verify again. Confirm saves server-side.
  4. Ready → **Start Bot**: NDJSON stream ticks 5 real startup steps only as each real check completes (Connecting to MT5 server, Syncing account & balance, Loading market data, Checking AI model readiness, Trading engine online). If AI key is missing/unconfigured, AI readiness row is an honest **warning** (amber) and bot starts monitoring-only with **no new AI trades**.
  5. Live dashboard: Live status, model chips, profit eye hide/show, real open-trade count and real win rate (`—` if no real closed trades or positions not reported), Balance/Equity/Free margin/Margin/Margin level strip, Market scan from real `lastSignalSummary`, Live trades + History tabs, clear white **Stop Bot** (halts new entries only) and **Disconnect** buttons. No VPS or kill-switch controls in UI; backend safety checks stay enforced.
- Strong blue theme + blue logo everywhere: public header/hero/footer, login, `/home` header/footer, admin shell (`workspace.css` `.cw-theme-blue`), favicons/OG image. Workspace theme normalizer locks to `"blue"`.
- Auth preserved: Supabase email auth (12-char minimum password, password eye, terms checkbox) and Google OAuth untouched and verified present in DOM. Sign up / Sign in tabs now also render on `/sign-in` (live site previously hid them).
- Clean admin (`ControlConsole`): old duplicate route `/cb-control-no-acces` redirects to `/cb-control-10111-no-access`. Clean tab labels, legacy `TickwireDemoExecutionPanel` (kill switch / worker controls) removed from admin UI, legacy strategy telemetry and strategy toggle switches removed, return-to-client links kept, 15 help popovers preserved.
- Legacy `/api/strategy-library` endpoint and route removed.

### Stage 3 — Retired strategy archive & AI-only runtime
- Verified SHA-256 byte equality with archive copies, then removed from active source:
  `playbook-strategies.ts`, `regime-gatekeeper.ts`, `sandbox-engine.ts`, `strategy-library.server.ts` (plus unmounted `SandboxEnginePanel.tsx` and `routes/api/strategy-library.ts` moved into `archive/retired-strategies/`).
- `archive/retired-strategies/manifest.json` lists all 8 files with SHA-256 and status `RETIRED_ARCHIVED_NOT_FOR_EXECUTION` (folder status `RETIRED / ARCHIVED / NOT FOR EXECUTION`).
- Worker (`tickwire-worker.server.ts`) no longer imports or calls retired strategies, regime gatekeeper, legacy strategy toggles, OR the legacy RouterLab fallback block. Direction/setup comes **only** from `runAiBrainDecision` (OpenRouter AI Brain, strict zod schema, expiry check, wrong-symbol rejection, idempotent intent reservation). If AI fails/malformed/expired/unconfigured → `NO_SIGNAL`, zero new orders, non-AI position safety management (SL, trailing, break-even, profit vault, daily loss, margin guard, kill-switch backend pin) continues safely.
- Symbol policy allows any broker-verified symbol (`XAUUSD`, `BTCUSD`, Weltrade symbols, broker suffixes when explicitly verified). Demo account identity pin is broker-neutral (Weltrade, Exness, etc.).

### Glitch fixes (owner-reported reloads / flashing old pages / jumping back to broker or currency screens)
1. **`/home` infinite spinner bug fixed:** `CBMemberPage` previously left `loading=true` on `_screen === "home"` and returned the legacy `<CBMark/>` spinner before `<BotFlowWorkspace>`. Now `/home` renders `<BotFlowWorkspace>` right after auth resolution.
2. **Signed-in flash on `/` fixed:** `src/routes/index.tsx` previously rendered the public marketing/sign-up page for one frame before navigating signed-in users. It now renders a blue brand splash while redirecting to `/home`.
3. **Session drop on transient auth error fixed:** `SiteAuth.tsx` `refresh()` previously called `setUser(null)` when `supabase.auth.getUser()` hit a network/server error (common when returning to a backgrounded tab and refreshing an expired token). It now falls back to local `getSession()` user so a brief network blip does not kick the user to `/sign-in`.
4. **Random step jumps fixed:**
   - Client: `activeStep` uses `stickyStep` pinned on initial load and changed only by explicit user clicks or confirmed actions — background 3.5s polls and tab-focus refreshes update balances/trades without yanking the user to another screen.
   - Server: derived workspace `step` uses persisted broker `connectionStatus === "CONNECTED"` (not a single transient MT5 reconcile timeout) and forces `"ready"` when bot `session.running` is true (Live dashboard always shows while running).
   - Verified in Chromium on real `/home`: changing mocked server step from `connect` → `models` during background polls did NOT move the user off the Broker screen.

---

## 2. Reference videos & screenshots audit

Folder `https://drive.google.com/drive/folders/1hLjsN6j1se870ffz6b_PgXL2QAGxulII` contains **15 MP4 videos** (14 TikTok clips 22–65s each + `VID_20261226_025310_145.mp4` 53s) and **no separate screenshot image files**. Reference screenshots also came from the PDF build brief.

- **Before the owner's 2026-12-28 confirmation request:** only **5** reference clips had been reviewed (4 short TikTok clips saved as frame sheets `tiktok1_01`–`tiktok4_01` and the main recording `VID_20261226_025310_145.mp4`), NOT all ~14. Exact mapping of the 4 early `tiktok1..4` aliases to filenames was not preserved after compaction, so I do not guess which 4 they were.
- **After the owner's confirmation request:** all **15** MP4s were downloaded directly from the link-shared Drive folder (exact byte sizes matched Drive metadata for all 15) and reviewed via labeled full-duration contact sheets (6 evenly spaced frames per TikTok; 16 frames for `VID_20261226_025310_145.mp4`), plus frames at key moments. None were inaccessible. Audio track narration was not transcribed word-for-word; visual screens/layouts/steps were inspected directly from frames.

### What the references show vs our build (intentional differences vs real gaps)
- Reference startup card (`HF PI Bot` / `HF AI Bot`): model chips, `Starting bot` checklist with 5 ticks (Connecting to MT5 server → Syncing account & balance → Loading market data → AI agents analysing market → High-frequency engine online). Our checklist and model chips match in layout and blue color; step 4 truthfully checks AI model readiness and step 5 says "Trading engine online" (no fake HFT claim).
- Reference V14 workspace: header logo+name, `YOUR TRADING WORKSPACE` / `Welcome back.`, 3 summary tiles, model chips, Starting checklist, `Connect MT5` card with account/password/server and single `Connect & start bot` button, badge `Lifetime membership`.
  - **Intentional differences:** we do NOT show `Lifetime membership` (owner's brief: no lifetime-price invention; we show real tier or `Live` when running); we do NOT use TeraFX branding; brief explicitly required a separate symbol **Verify** step before Start so we use steps `Models → Broker → Symbol → Start` instead of one combined button.
- Reference V06 desktop dashboard: blue background, Live badge, model chips, Profit / Trades / Win Rate cards, Market scan board with BUY/SELL rows. Ours matches card layout/colors. **Difference:** reference market scan board shows many symbols scanning simultaneously; our workspace flow trades/scans the single verified symbol and shows its real signal summary (`Market scan`) — we do not fabricate a multi-symbol scan board.
- Reference MT5 Trade & History screens (V01–V15, mostly phone-recorded MT5 app): Balance, Equity, Margin, Free margin, Margin Level (%), positions with symbol, lots, open→current price, floating P/L, History with closed P/L. Our Live dashboard shows all of these. Losses are black on light pill per owner brief (reference MT5 uses red text for losses).
- Reference chips sometimes show `Gemini Hydrogen Super` and MT5 accounts on `Exness-MT5Real*` (real servers) or `TeraFx` label — deliberately excluded per brief/safety rules. Reference V08/V14 confirm `BTCUSD` positions and most others confirm `XAUUSD` (`XAUUSDm` on Exness, where broker suffix `m` is expected and must be verified explicitly or exact `XAUUSD` typed on brokers that offer exact `XAUUSD`).

---

## 3. What is NOT done / Left for the owner or next AI

1. **Live Render site is in maintenance mode for the public:** `https://cb-3gcb.onrender.com/` returns the red "UNDER CONSTRUCTION — We'll be back shortly" card. Signed-in admin/owner accounts bypass it. To open the public homepage after deploying, go to Admin → Website Settings and turn maintenance OFF (only when owner is ready).
2. **Nothing merged or deployed yet:** PR targets `main`. Merging requires owner's explicit approval after reviewing screenshots. Render auto-deploys `main` if connected — check Render dashboard settings first.
3. **Owner must verify on their real accounts/keys (NOT run in this sandbox — no secrets present):**
   - OpenRouter live probe (`Check availability` / live test in Admin → AI Models & API Keys) for allowlisted IDs: `openai/gpt-5.5`, `anthropic/claude-sonnet-4.6`, `x-ai/grok-4.5`, `google/gemini-2.5-flash`, `google/gemini-2.5-pro`. Confirm exact model IDs exist on the owner's OpenRouter account and account has credits (pay-as-you-go, metered, not unlimited). Set `OPENROUTER_API_KEY` on **Render** (server env, never browser).
   - Connect real MT5 **demo** account (Raw Spread demo if that is what owner meant by "raw account" — confirm with owner; real-money raw accounts stay blocked by demo pin). Verify exact `XAUUSD` and `BTCUSD` (or suffix variant shown by broker via Verify candidate list).
   - Run the **1-trade demo safety check** on each symbol from the Ready screen from the Ready screen before Start (backend `autonomousExecutionReady` requires `brokerDemoAcceptedAt` for that symbol).
   - Supabase Google OAuth round-trip on `https://cb-3gcb.onrender.com` (check Google Cloud authorized redirect URI and Supabase redirect URLs include `https://cb-3gcb.onrender.com/...` callback).
4. **Real-money trading remains disabled** by design. Owner mentioned "raw account XAUUSD, BTCUSD" — if they meant a real-money (non-demo) raw-spread account, current backend deliberately blocks it and they must explicitly decide whether to ever allow real-money trading (not part of this PR).
5. **Optional future enhancements:** audio transcription of videos if owner wants exact spoken words; multi-symbol scan board on dashboard only if real per-symbol scan results are implemented in worker (never hardcode rows); moving `/settings` and `/ea` off legacy `MemberWorkspace` if owner wants those screens rebuilt too.

---

## 4. Render deployment & environment variables (names only — never commit values)

Render service: `https://cb-3gcb.onrender.com`
- **Runtime:** Node 24.x (`packageManager: pnpm@12.29.0`), Nitro `node-server` output.
- **Build command (from repo root):** `corepack enable && pnpm install --frozen-lockfile && pnpm run build:production`
- **Start command:** `node artifacts/coyn-booster/.output/server/index.mjs`
- **Server env vars to check/set in Render dashboard:**
  - `OPENROUTER_API_KEY` (required for real AI trades), optional `OPENROUTER_BASE_URL=https://openrouter.ai/api/v1`
  - `TICKWIRE_API_KEY` (`tw_ro_...`), `TICKWIRE_TRADING_API_KEY` (`tw_live_...` Tickwire trading key pinned to demo), `TICKWIRE_ACCOUNT_ID`, `TICKWIRE_WEBHOOK_SECRET` (as currently configured)
  - `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only), `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public build-time vars — Render must pass them at build time for browser Supabase client)
  - `POSTGRES_URL` or `DATABASE_URL` (server Postgres pool used for workflow state, session, intents, audit)
- **Supabase DB:** table `public.cb_member_bot_workflow` is auto-created by `BOT_WORKSPACE_DDL` on first workspace API call (RLS enabled, revoked from `anon`/`authenticated`; accessed only by server). No destructive migrations, no user or trading history deleted.

## 5. Safe staging / rollout procedure (keep production untouched until approved)

1. Review this branch's PR and screenshots. Do NOT merge until owner says "merge".
2. Best practice: create a separate Render staging web service (or Render preview environment) pointing at `feat/coyn-core-flow-and-cleanup` with its own env vars, then connect a test MT5 demo account and verify:
   - Google login + email sign-in/sign-up tabs + password eye
   - Model select → Continue disabled at 0, enabled at ≥1
   - Broker demo connect (verify password eye and account number eye)
   - Verify `XAUUSD` and `BTCUSD` (exact detected symbol shown) → Confirm
   - 1-trade demo safety check → Start Bot (watch 5 real ticks) → Live dashboard → Stop Bot (stops new entries, leaves open positions safe) → refresh page while running (must land back on Live dashboard, not old setup screens).
3. If switching Render accounts later: reconnect GitHub repo, re-enter all env vars, update Supabase Auth Site URL + Redirect URLs and Google OAuth redirect URIs, update custom domain DNS, and only then switch traffic. Do NOT rotate/revoke existing Tickwire or OpenRouter keys or disconnect the live demo before the new environment is proven.
