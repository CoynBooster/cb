# AI Gateway, MT5 Provider Research & Safe Staging Migration Guide

**Updated:** `2026-12-27`

Keep these **three services completely separate** — their API keys are NOT interchangeable:

| Service | Role in Coyn Booster | Current Setup |
| :--- | :--- | :--- |
| **A. AI Model API Gateway** | Analyzes structured market/account snapshots and returns strict `BUY / SELL / WAIT / CLOSE` decisions | **OpenRouter** (unified pay-as-you-go gateway) |
| **B. MT5 Hosted API Provider** | Hosted MT5 terminal, live broker quotes/candles, symbol specs, and demo order execution | **Tickwire** (keep active demo untouched until replacement is verified) |
| **C. Website Hosting** | Hosts Coyn Booster web app, backend routes, and environment variables | **Render** (+ Supabase Postgres/Auth with Google login) |

---

## 1. AI Model API Gateway — OpenRouter (Verified `2026-12-27`)

Source: `https://openrouter.ai/pricing`

| Plan | Platform Fee | Models & Limits | Spend Controls |
| :--- | :--- | :--- | :--- |
| **Free** | `$0` | 25+ free models across 4 providers, **50 requests/day** | No budgets / spend controls |
| **Standard (pay-as-you-go)** | **5.5%** on credit purchases (zero markup on tokens) | 800+ models across 100+ providers, provider list price | Budgets, spend controls, prompt caching |
| **Business** | **8%** on credit purchases | Same inference prices, up to 1,000 workspaces | Advanced notifications & controls |

- Failed or fallback attempts that return an error are **not** charged for model tokens.
- One OpenRouter key does **not** include unlimited bundled usage — paid model calls consume your credit balance at each model's published price.
- Pay-as-you-go removes fixed consumer-chat subscription caps, but provider rate limits, outages, model availability, and account balance still apply.
- Representative published model rates *(check live rates inside OpenRouter before enabling)*:
  - `x-ai/grok-4.5`: `$2 / $6` per 1M input/output tokens
  - `anthropic/claude-sonnet-5.5` / `haiku-5.5`: verify exact slug available to your key via **Admin → AI status → Check availability**
  - **`"Gemini Hydrogen Super"`** is **not** an official Google model name and is excluded from the Coyn Booster allowlist.

---

## 2. MT5 Hosted API Providers Comparison (Verified `2026-12-27`)

| Provider | Real Hosted MT5 Terminal? | Free Trial & Card Rule | Sandbox vs Real Broker Demo | 1 Account / mo | 5 Accounts / mo | 10 Accounts / mo | Notes & Limits |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Tickwire** (`tickwire.io`) | Yes | **7 days, 1 account (shared IP), no card** (1 trial per customer) | Has **free simulated sandbox** (does NOT prove Weltrade demo symbols!) | **$12 USD** (`$14` own IP) | **$60 USD** (`$70` own IP) | **$120 USD** (`$140` own IP) | REST, WebSocket/Socket.IO, idempotent orders, pre-trade hook, MCP server. Account parked when trial ends. Pro `$649/mo` (60 accts), Premium `$1,099/mo` (110 accts). |
| **MetaApi** (`metaapi.cloud`) | Yes (SDK-first) | Homepage lists **17-day trial** (1× per account, `$5` signup bonus, 1 free MT account)* | Must connect a real broker demo to verify Weltrade symbols | **$30 USD base + PAYG** | **$30 base + PAYG** (check live calculator) | **$30 base + PAYG** (check live calculator) | Extended plan `$100/mo` + PAYG. Exact G1/G2 PAYG totals were not exposed in static scrape — verify inside MetaApi's dashboard calculator before subscribing. |
| **PropMetaAPI** (`propmetaapi.com`) | Yes | **10 days, 5 active accounts, no card** — **work/company domain email required** (Gmail/Outlook/Yahoo rejected; 1 trial per org) | Must connect a real broker demo | Plan starts at **$500/mo** (100 active) | **$500/mo** (100 active) | **$500/mo** (100 active) | REST, WS, HMAC webhooks, idempotency, gateway risk trackers. Sized for 100+ accounts. |
| **MetaTrader API** (`metatraderapi.net`) | Yes (REST/WS/gRPC) | **No free trial** | Must test on a paid seat with broker demo | **€12** (excl. VAT) | **€60** (excl. VAT) | **€117.50** (excl. VAT) | Graduated per-seat pricing (`€12` seats 1–5, `€11.50` seats 6–45). No SDK lock-in. |

*\*A third-party comparison listed a 7-day MetaApi trial while MetaApi's live homepage lists 17 days. Confirm terms at signup. Do not bypass one-trial-per-customer rules.*

---

## 3. Environment Variables for Staging (Placeholders Only — Never Commit Secrets)

Add these **only in Render → Staging Service → Environment** (never in Git, frontend code, or chat):

```bash
# AI Decision Brain (OpenRouter)
OPENROUTER_API_KEY=<private-openrouter-api-key>
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
CB_AI_BRAIN_MODE=openrouter
CB_LEGACY_STRATEGIES_RETIRED=true
CB_LEGACY_STRATEGY_LIBRARY=false

# MT5 Hosted API (keep production Tickwire untouched until staging passes)
TICKWIRE_API_KEY=<staging-or-test-mt5-api-key>
TICKWIRE_ACCOUNT_ID=<staging-demo-account-id>

# Existing required platform variables (copy securely in Render if creating a new account)
DATABASE_URL=<supabase-postgres-connection-string>
SUPABASE_URL=<supabase-project-url>
SUPABASE_ANON_KEY=<supabase-anon-key>
SUPABASE_SERVICE_ROLE_KEY=<supabase-service-role-key>
AI_KEYS_ENCRYPTION_SECRET=<long-random-stable-secret>
```

---

## 4. Safe Staging Migration Checklist

1. Keep your current **production** Render service, Tickwire demo account, Supabase database, and Google login untouched.
2. Create a **separate staging service** in Render pointing at this branch (or approved merge).
3. Create your own **OpenRouter** account, top up a small test balance (e.g. `$5`), create a server-side API key, and set `OPENROUTER_API_KEY` in **Render Staging**.
4. In Render Staging, set `CB_AI_BRAIN_MODE=openrouter` and `CB_LEGACY_STRATEGIES_RETIRED=true` so retired strategies in `/archive/retired-strategies/` never fire.
5. Open **Admin → AI status → Choose your AI models**:
   - Select 1 primary model and optional reviewer(s).
   - Set daily/monthly spend caps (default `$2/day`, `$20/month`).
   - Click **Check availability**, then **Run live test** on each selected model.
   - Only models showing **Test passed** are verified on your OpenRouter key.
6. Verify Weltrade demo symbols (`FX Vol 20`, `FlipX 1`, `FlipX 2`) against the connected MT5 demo account's authoritative symbol list and contract specs (`symbol-policy.ts` strictly blocks `SFX Vol`, `PainX`, `GainX`, `SwitchX`, `Crash`, `Boom`, `Spike`).
7. Keep testing strictly **demo-only**. Only promote to production after matching staging evidence and explicit owner approval.

### If Moving to a New Render Account
Remember a new Render account does **not** automatically inherit anything. Transfer/reconnect:
- GitHub repository link (`CoynBooster/cb`)
- All environment variables & secrets above
- Supabase project credentials & allowed redirect URLs (for **Google login**)
- Custom domain DNS records (if any)
- Background worker/cron settings and Tickwire/Paystack webhook URLs

---

## 5. Reference Site Inspection Report (`https://terafx.club/`)

1. **Public pages accessible:** Landing page `https://terafx.club/` returned `HTTP 200`.
2. **Original HTML/source retrieved:** Only the public client-rendered SPA shell HTML was returned (`<title>Tera FX Bot — AI High-Frequency Trading Bots</title>`, `#0a0f1e`, Google Fonts `Exo 2` / `Orbitron`). Private dashboard HTML/source was **not** accessed or scraped.
3. **Layout recreated from uploaded screenshots & sample videos:** 3-tile summary (`AI models selected`, `MT5`, `Gateway status`), stacked selectable full-width model cards with provider mark, name, exact model ID, role description (guidance only), right-side toggle, spend/usage summary, and save/test actions.
4. **Assets:** Uses Coyn Booster's own local SVGs under `artifacts/coyn-booster/public/model-providers/` (OpenAI, Anthropic, Google) with safe text badges for `x-ai/` and neutral unknown aliases. No TeraFX branding, logos, or fake `$75/$150/$300/$350` prices were copied.
5. **Brand colors:** Preserves Coyn Booster's existing **Original Crimson/Charcoal** default (and optional **Blue** workspace appearance toggle) — public homepage and Google sign-in remain untouched.
