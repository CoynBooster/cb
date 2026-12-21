# Repository consolidation verification — 2026-12-21

## Destination and outstanding Git action

Repository CoynBooster/cb. Owner requests main as single final branch. Existing PR #1 contains the complete project plus consolidation; no new permanent branch was created. Main last checked still has only initial commit efb54cf5ae27402bfe4e85418615792e1df20519 and initial README. This report DOES NOT claim main was merged. Tool can publish/update PR, not mark draft ready, merge, delete branches or change default branch.

Exact owner action: PR #1 → Ready for review → Merge pull request → Confirm merge. Verify files/commit on main, then optionally Delete branch. Check connected deployments after merge; source consolidation is not proof of a successful production release. The source snapshot before consolidation is in verified publication commit 43aa3d906be86f047f2611d0be5ef3e007fd6778. Final PR head/commit is returned in GitHub publication metadata and the normal commit history (not a self-referential hash inside this report).

## Work performed

- Inspected root/workspace/package/build configuration, active website/backend/worker/db boundaries, complete tracked file/hash inventory, legacy archive instructions and references, branding assets and failed Git build log.
- Eight required root guides now present: START-HERE.md, AGENTS.md, AI-TRADING-ENGINE.md, HFT-STRATEGY-REQUIREMENTS.md, MT5-SETUP.md, DATABASE-MIGRATION.md, ENVIRONMENT-SETUP.md and NEXT-STEPS.md. README points directly to them; chronological handoff retained as secondary history.
- Explicit actual model state NONE for trading; legacy exact model identifiers listed as source strings, not current provider endorsements. PDF extraction/provenance/schema validation, M1/M5/trend/breakout/pullback/scalping, optional voting/fallback and deterministic execution/risk architecture fully documented as requirements where unimplemented.
- Standalone MQ5 not altered: SHA256 abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1. It remains a real monitoring-only export with blank token, not an invented trading EA. Generator parity and source safety tests exist. Approved Coyn Booster SVG also unchanged (asset inventory includes hashes).
- Removed 153 byte-identical .migration-backup copies with mapping/hash evidence. Retained differing historical source, labelled explicitly non-deployable; active application imports do not depend on that fragment. Removed nine obsolete historical manifests/lock/deploy configs and six unreferenced old brand/metadata assets. Distinct runtime packages and relative UI scaffolds not deleted just because similarly named. Original historical copies remain in Git ancestry.
- Added deterministic source-only environment/asset audit script and JSON inventories. No stored env values read/exported.
- Website schema baseline SQL generated from exact current runtime DDL, including server-only/RLS grants; parity test added. No hosted migration/data change.
- Repaired pnpm CI installation policy: Firebase/protobuf optional postinstall scripts explicitly declined instead of auto-allowing every package. Lockfile preserved, no registry authentication change. This addresses observed ERR_PNPM_IGNORED_BUILDS before compilation.
- Updated obsolete built-server test: current /api/cb routes correctly reach Supabase auth and return JSON 401 to anonymous requests, not legacy proxy 503. Legacy Clerk proxy remains guarded; missing-token heartbeat 401, /admin and disabled /preview 404 tested.

## Check results

- Clean `pnpm install --frozen-lockfile`: PASS on Node 24.21.0 / pnpm 12.29.0. Optional model/framework skills approval notices remain informational; no broad script permission bypass.
- Full workspace typechecks and build: PASS again after final asset cleanup; both actual app and separate backend compiled. Build emits existing chunk/directive warnings; no test/build failure was hidden.
- TypeScript safety/integrity tests: **62 PASS**, including four new repository-integrity tests.
- Python fake-terminal tests: 34 PASS. No network/broker order called.
- Node built-server routing smoke: PASS after final build, verifying anonymous auth boundary, missing-token rejection, retired route/showcase isolation and served SVG.
- Isolated-showcase SSR/API-blocking smoke: PASS after final build. This is not member/Google/broker acceptance.
- New integrity checks cover all required guides/source boundaries, exact approved logo/MQ5 hashes, deleted-archive mappings with authoritative file hashes, exact generated schema/RLS parity and guide/public manifest links.

## Not claimed or performed

No merge to main, no new production promotion/settings/domain/secret changes, no user impersonation, no DB export/restore or old Clerk identity migration, no provider registration or paid service, no remote Windows changes, no MetaEditor compilation in sandbox, no AI inference, no broker-password connection, no demo order, no SL/TP/trailing/break-even acceptance, no HFT/profit/accuracy result. Refer to NEXT-STEPS.md for exact unfinished implementation/acceptance order.

The failed preview logs supplied before consolidation were Git install failures, not evidence of an IP ban, bad password or broken current production. A final clean local build doesn't itself prove a deployed authenticated workflow. Do not blindly promote either the showcase or the unrelated cb project's output.

Final source-tree audit: **518 files**, no credential-pattern matches, no private .env artifacts. This is a reviewed heuristic scan, not a guarantee against every possible secret format. All six retired asset/metadata paths were unreferenced by the active app at audit time. No approved branding URL was changed.

## Hosted build follow-up (same compiled source, 2026-12-21)

GitHub-published consolidated source commit **f594abcc4fea36a977af810d928851ed13702783** was cloned back into a separate checkout: all **518 tracked files matched exactly** with no missing/unexpected paths. Its actual website Preview in **cb-yfyn** (`dpl_6Z9SnRmvG8UKuUVx2AcXXUMWeFuM`) completed the frozen install, build and output deployment and reached **READY**. This confirms the observed install-policy repair in the hosted build, not a signed-in runtime/broker acceptance test.

The same commit's unused **cb** project compiled successfully but failed publishing with **STATIC_BUILD_NO_OUT_DIR: No Output Directory named "public" found after the Build completed**. It still uses a root-level Other/static configuration, unlike canonical cb-yfyn. This is a separate project-setting issue, not another failed dependency install or evidence that the canonical website build failed. Do not 'fix' it by copying a dummy public folder or static showcase into main. Keep cb-yfyn canonical; the owner may explicitly retire/disconnect cb's redundant Git deployment, or configure it deliberately as a separate app. No Vercel settings/deletions were performed in this repository-only task. This extra failing integration check may be visible on PR #1 and must not be hidden by claiming all hosted checks pass.

This final report-only follow-up records the hosted evidence; any later documentation commit has its own GitHub hash. Remote main remains unmerged until the owner completes PR #1.
