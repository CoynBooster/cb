# Clean workspace and optional blue theme — staged delivery

## Source checkpoint and scope

Based on main `c9f888f616cb34829e8b073759349db144ecc311` (PR73). New `feat/clean-workspace-themes` branch preserves that exact source checkpoint; no overwrite of main. Open PR55 (Performance) and PR74 (strategy controls) inspected and NOT merged/modified. This is the visual cleanup requested in the owner's latest message, together with safe parts of the attached staged brief. Full original instructions: `docs/requests/2026-12-27-owner-combined-brief.txt`.

Current framework: existing React/TanStack Start/Nitro workspace; member `MemberWorkspace`, admin `ControlConsole`, hosted MT5 status from existing authenticated backend, Supabase Auth/Postgres preserved. No database/configuration read or write, provider call, credential access, trading activation, archive move or production deployment performed. Current Render private deployed commit/entitlements/accounts NOT verified by this UI work. Do not infer branch publication is a production deployment.

## Reference and appearance

Used user-supplied screenshots ONLY for stacked card hierarchy/spacing and mobile controls. Original TerraFX HTML/private dashboard NOT retrieved; no third-party proprietary code/branding/providerlogos/prices/winrate/modelnames copied. Existing Coyn Booster mascot/logo stays unchanged. Crimson/charcoal default preserved. OceanBlue is a browser appearance preference only, not a provider/strategy selection; red losses/Stop/danger and greenrunning semantics preserved.

Theme control is available in member/admin headers, touch44px, keyboard-operable native details+aria-pressed choices. Non-sensitive enum `brand|blue` saved as `cb-workspace-theme-v1` in localStorage, synchronized across tabs and remounts. Default SSRbrand avoids browser-only access in rendering. Storage denial fails safely to brand/currentvisit instead of breaking workspace. Profile/Signout uses original component/session logic, now also visible in member header.

## Delivered changes

- Existing account form and current Tickwire account component preserved. No fake seeded account/balance/winrate.
- Existing Start/Stop and CloseAll action handlers move above scanner/settings, not duplicated. Original guards/confirmation logic retained. No automatic Start or trade/order settings altered.
- Compact backend-reported Market scan and live positions; no localfake next-scan countdown or oscillating progress bar. Existing multi-timeframe text kept behind expandable context and explicitly labelled lastreported; missing directions show dash. Existing logs/support/certificates/plans/account navigation retained.
- Trading instruments/lot/target settings under a native expandable Trading settings panel; not removed, still guarded while running. Full result messages can wrap instead of truncating away errors.
- New shared appearance selector in admin+member, scoped CSS outside publicwebsite; no homepage/auth layout change.
- Existing admin AI panel shows exact loadedprimary/fallbackmodel IDs as stacked read-only cards. No invented modelselection persistence, checkout, prices, model capability or active/verified status. Notloaded!=configured; configured!=successfulproviderreview. Actual model roles stay existing primary/fallback (NOT independent multi-model voting).
- Old Windows/VPS/token installer components, legacy chart-monitor overview and simulator no longer imported/mounted by ControlConsole. Original files/routes/keys/worker infrastructure remain in Git and unchanged. Source tracing: those JSX components are UI leaves; removal does not delete execution backend. Existing hosted-provider status/demo diagnostics/user/subscription/settings controls remain.

## Request stages — do not claim whole combined brief finished

1. Source/UI dependency audit and reversible branch checkpoint: performed. Live private Render/DB deployment audit remains external.
2. Mobile layout/appearance + obsolete mountedWindows/simulator cleanup: implemented; not blanket retirement of every legacy route/other page. No arbitrary deletion of usefuladmin tools.
3. Archive/disconnect all old strategies: NOT performed. This changes actual trade selection and must be a separate staged, tested execution change. Keep current source and ledgers; never claim this UI switched to AI-only.
4. OpenRouter/MT5provider pricing/trials research: NOT performed in this layout PR; current Tickwire/RouterLab config unchanged. Need official-current sources and actualaccountavailability before integration.
5. Newstaging/provider/AIaccounts, secrets, hosting/payments: NOT provisioned/changed; requiresownerentryandexplicitcostapproval, no trialevasion.
6. AI-only decisionbrain/multi-modelconfig/spendcaps: NOT implemented. Existing localstrategy/fallback behaviour unchanged, in particular not yet brief's AI-failureWAIT semantics. Future work must disable newentries safely while keeping approved open-positionprotection, use serverallowlist/strictschema/expiry/idempotency and never silentlyfallback to retiredstrategies.
7. WeltradeFXVol/FlipXsymbolverification: NOT performed. No brokerdata/key access; do not call configured suggestions verified or enable any of those instruments. RejectedSFX/spikefamilies are not silently activated by this PR.
8. Liveprovider/AIexecution/backtests: NOT run; UI/localtests aren't evidence.
9. Production deployment/provider replacement: NOT performed; ownerapproval+matchingstagingevidence required.

Important pending conflict: user's attached latestbrief wants archive-oldstrategy+AI-onlyWAIT, while PR74 proposes additional legacystrategycontrols. Don't merge both blindly; clarify intended order and preserve useful source. This UI PR deliberately does not choose a new execution engine behind the owner's back.

## Verification and owner acceptance

Automated checks and local browser evidence recorded in PR. Visual layout may be exercised only via existing explicitlyisolated `/preview` mode (all auth/account/trading routes503); no owner impersonation or production connection. No realbroker or AIcalls. If automaticVercelpreview is accountblocked, report honestly and use local renderedlayout evidence; don't claim a hostedreadybrowsercheck.

After reviewed merge and owner Renderdeployment, check actual member accountsummary, sidebar/touchtheme/profile, settings expansion and loaded data without pressing Start just to verify CSS. Blue persists afterreload and switchingmember/admin. Publichomepage/auth unchanged. No VPS install/newtoken required. Rollback is source release; theme can be reset via CBOriginal without wipingaccount or browsercredentials.

### Recorded local results

- Baseline fullsafetysuite258/258passed before editing.
- Final fullsafetysuite266/266passed; eightnewtests cover enumvalidation/persistence/storagedenial/headercontrols/tradingcontrolorder/semanticcolours/legacyUIunmount/modeltruth. Existing sourceassertions for removedfakecountdown/legacymount updated to new intended behaviour; strategy/tradingtests untouched.
- Frozeninstall/fullworkspace typechecks+build passed. No dependencies/lockfile changed.
- Local real Chromium145/Playwright1.58.2 isolatedpreview exercised390x844 and1280x800: blue/original toggles, browserstorage/reload, member-adminremount, nativecollapsedsettings, sidebarAIstatus, realemptyconfiguredmodelcards, profile/signoutpreviewfeedback, nohorizontaloverflow. LocalStoragegetter-denial exercised; memorytheme works and persistencewarning shown. Startdisabled, privateAPI503 checked, no pageerrors. Testbrowser dependencies installed OUTSIDE repo; screenshotcode did not access account/providerdata. All screenshots labelled local disconnected layout evidence; no production/session evidence.
- No strategyretirement, AIbrain/providercomparison/modelallowlist/saveAPI/spendcap or paidmodelselection implemented. Original brief preserved for following stages. Do not treat decorativecards as a functioning multi-modelselection/coordinator.

### Simulator dependency audit

`SandboxEnginePanel.tsx` imported only `scalper-engine/sandbox-engine` plus risk-policy constants and held all its own React simulation state. It created a fixture balance1000, default scenarioBREAKOUT_SPIKE, advanced with a650msclienttimer, and never contacted broker/orderHTTP. `sandbox-engine.ts` uses deterministic scenario price/spread/volatility generation (stepSandboxEngine), fixed defaultfixture time and symbol specs. It is an engineering demonstration of guard/trail/profit-floor behaviour, NOT historical broker simulation, realmarket ticks, proof of profitable strategies or account P&L. Removing its mounted adminpanel does not delete the engine source/tests or change real execution. It is not auto-promoted into new AIstrategy rules. Both panel and engine retained in Git for subsequent archive stage.

Additional narrow status correction: botcard's new account-data badge depends on an actual displayed snapshot, not merely execution configuration being present. No snapshot shows "No fresh account data". Smaller320px localbrowser member/admin/themeoverflow check also passes. Still no realaccountdata test.

## Owner follow-up: reference URL, calculations and model marks

Public `http://terafx.club` was fetched after owner supplied it. Readable public content returned only the title "Tera FX Bot — AI High-Frequency Trading Bots" and heading "Automate your trading with high-frequency AI bots". No authenticateddashboard HTML/tradingrules/servercalculation source was exposed by that read. No privateaccess, scrapinglogin or proprietaryengine extraction attempted. Screenshots establish visiblecard/summary/scan/tradelist workflow only; do not claim exactstrategy/AIvote/lot/entry/exit/profit calculations reproduced from them. Previouslayout not a faithful cloneofprivateengine; largerAI-onlyreplacement remains unfinished stagedwork.

Added locallyhosted provider marks for explicit `openai/`, `anthropic/`, `google/` namespaces using reviewed SimpleIcons source withlicense+sourceattribution under public/model-providers. PreserveactualconfiguredID. `x-ai/` and `minimax/` use explicit textlabels where no reviewed artworkisavailable. Unknown/customgatewayaliases stay neutralAIbadge—even a namecontainingGPT orGemini doesnotindependentlyproveprovideravailability. Do not mislabel gateway aliases or use custom "Gemini Hydrogen Super" name asofficialmodel. Marks identify configuration only, NOT workingkey, connectedmodel, affiliation, licensingentitlement, newsaccess orprofitability.

Existingactualprimary/fallbackcards gain a three-card configuration summary, not a fake storefront. No artificial prices, selector saveAPI, checkout or successfulproviderbadge invented. Realmulti-modelselection/OpenRouterbackend/AI-onlydecisions stillnotimplemented. No brokerstrategy orexecution changes.

Review issue reproduced in actuallocalbrowser beforeCSSfix: member320px popover boundingboxx=-64.75px, width276px. Priornohorizontaloverflowcheck missedleftclipping. Mobilepopover now anchored to header/viewportright12px withmaximumwidthviewportminus24, not -72px relativeoffset. Add actual elementboundsacceptance at320/360/390/768/1280 for bothmember/admin; don't claim nooverflow alone provescontrolsvisible.

Follow-up verification: safety268/268PASS, fulltypechecks/build/builtrouting/previewSSRboundariesPASS. LocalChromium confirmed actual theme-popover left/right bounds at320/360/390/768/1280px for BOTHmember/admin; previous320x=-64.75 nowx=32,width276. Repeated reload/remount/storagedenial/nooverflow checksPASS. AllthreebundledSVGs served200 and browserdecodedwithnaturalwidth. Modelprovider mapping namespace/unknownalias and localassetprovenance tests added. No actual APIkey/modelresponse/backendconfigurationverified. No external third-party dashboardbrowseraccess performed beyond publictextfetch.
