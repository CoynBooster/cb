# Outbound worker release verification — 2026-12-21

## Released application identity

Reviewed application source: **058f294e879cf272f9f4c6095e650ae4f88916ab**, in PR #2 `feat/outbound-demo-vps`, based on merged main f30f3b0. Both Git deployment checks PASS, Agent Review PASS and Security Review PASS. No warnings dismissed or checks bypassed. PR #2 is not merged into main by these tools; the owner must merge it to keep Git main aligned with this directly deployed release. Do not redeploy older main assuming it includes this follow-up.

Actual-app Production build **dpl_9giQY8pZKLy6kUp4vuy97ahMTnTD** READY; source metadata matches 058f294; no CB_PREVIEW_SHOWCASE flag was supplied/present in deployment environment keys. Built with Production settings, then promoted after completed checks. `www.coynbooster.site` inspected afterward resolves to this exact deployment. This is NOT the isolated layout showcase. Existing Supabase/POSTGRES environment reused; no chart token or broker credential touched and no new worker credential issued on behalf of the owner.

Bounded post-release request evidence: homepage `/`, logo and JS assets 200; `/api/cb/site/availability` 200; no runtime error records returned for this deployment in the queried ten-minute window. `/api/cb/certificates/public` still 401 as previously documented—unrelated public certificate migration remains unfinished. No claim every authenticated path passed. No new-worker heartbeat existed because Windows install has not occurred. Whether the existing chart terminal is currently running requires fresh telemetry; source preservation is not evidence of a current live VPS connection.

## Local and preview verification

- **92 TypeScript tests**, **65 Python fake-terminal tests** PASS. Workspace typechecks/build, built-server auth/API-boundary/route tests and isolated-preview smoke PASS. Test source/hashes reviewed; exact existing MQ5 unchanged.
- Review fixes included permit expiry after slow broker precheck, final account/demo/permission/quote/exposure recheck before send, browser-independent cached-status expiry/refresh failure handling and file-based Windows connector check (avoids PowerShell -c quoting).
- Actual-app Preview **dpl_6uDHJ7dkmdYxuyic5JZurB8CZjuy**, source 058f294: `/health` rendered Authentication configured / Database connected (including additive schema initialization); signed-out `/api/cb/owner/vps` responded Sign in; `/api/cb/vps/poll` rejected absent worker credential. No real owner impersonated, token issued or SQL manually applied.
- Isolated layout Preview **dpl_Hp299A1s2LtHmefe842HDcVoxDtn**, source SHA 058f294 verified READY: mobile390x844 and desktop1280x800 private console Connection setup panel inspected. Check VPS connection gives explicit preview feedback; offline/uninstalled status and unavailable actions correctly shown. Credential setup and optional demo controls inspected in initial layout revision; final revised status also checked. Screenshots delivered. No actual account/admin API bypass into real users. The isolated layout deployment alone has CB_PREVIEW_SHOWCASE=true and must never be promoted.

## Windows package delivery

`Coyn-Booster-Outbound-Windows-Worker.zip` and `Windows-VPS-Setup-Instructions.md` exposed for download in chat. Reproducible package command:

```sh
python3 scripts/package-outbound-worker.py /tmp/Coyn-Booster-Outbound-Windows-Worker.zip
```

Allowlist contains ten source/script/instruction files plus READ-FIRST and SHA256SUMS. ZIP manifest hashes checked. No private config, token, .set, DB/state or password included. Version at code 058f294 contains final reviewed adapter, file-based connector check and setup scripts. Later documentation-only follow-up does not change runtime package. Start with `workers/mt5-monitor/OUTBOUND-WINDOWS-SETUP.md`.

## What still needs owner participation

1. Sign into deployed website's private Administration → Connection setup → Windows VPS connection. Generate **dedicated worker credential** using exact demo login/server/symbol. This does not replace existing chart token; do not generate another chart token.
2. In Windows RDP session, download/extract worker ZIP. Install official supported Python if needed, then run installer from extracted folder:
   `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install-Outbound.ps1`
   It prompts for local paths/nonsecret binding/actual commission and a PRIVATE hidden worker credential. Never share passwords or token in chat. No broker password collected by installer.
3. Leave MT5 logged into exact Exness demo and read-only worker open. Compare actual website balance/equity/quote and last heartbeat to terminal. Send **read-only test**; require actual PROBE_OK acknowledgement. A running process or queued instruction is not acceptance. Return only redacted status/error, not Inputs/credential/config secrets.
4. Optional one-shot demo entry requires separate deliberate local typed activation and explicit reviewed website request, real strategy signal and all actual broker checks. WAIT/no trade is valid. Do not force orders or remove risk/identity constraints to generate an example. Stop cannot guarantee cancellation of already-delivered work or flatten existing positions.
5. Merge PR #2 into main after reviewing results, verify main and builds. Current direct Production release is functional source preparation, not a Git merge. No tool here can merge or remotely install Windows.

## Precisely NOT verified/completed

No Windows RDP/desktop access, Python-wheel/PowerShell/DPAPI/task installation, actual new-worker heartbeat or credential generation, actual MT5 account/password/market-data comparison, actual broker order/check/fill/SL/TP/closing result or latency measurement. No live AI provider inference or AI strategy integration. No remote close/modify/BE/trailing/flatten or continuous autonomous trading loop in this increment; no universal multi-user provisioning. Real money rejected/disabled. One confirmed demo entry limit and durable uncertainty barriers intentionally remain. This is not a fully functional universal AI trading platform or HFT/profitability proof.

All software-delivery/preview/package/release/report tasks have outcomes. Actual Windows installation and Exness acceptance remain external, explicitly incomplete and require the owner/operator. Do not mark these external tests passed just to make plan progress read complete.
