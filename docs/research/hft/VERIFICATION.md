# PDF update verification

Scope: five uploaded PDFs, structured/page-cited research review, original isolated EMA Strategy Tester adaptation, installation/testing guide and two root discovery links. No application route, live trading service, existing MQ5 monitor, database, provider key or account token changed.

- Five original PDF file lengths and SHA256s checked against uploads: PASS (4,649,842 total bytes; 11/14/50/2/180 pages).
- Key methods/code/results extracted and reviewed with 1-based file page references. Formula/diagram extraction is not treated as a complete visual mathematical audit. Originals remain byte-for-byte preserved; attribution/license restrictions noted.
- Four Python **source/provenance** tests: PASS (original hashes, cited page bounds, strategy evidence flags/implementation path, tester guard/source precheck presence, unchanged monitor).
- Existing 62 TypeScript safety/integrity tests: PASS. JSON parse, delimiter sanity and git whitespace checks: PASS. Delimiter/source checks are NOT compilation or execution.
- Exact existing monitor SHA256 remains abba82e1e4a3c927c78af786af575f9d3d6c92945da2b0ff689a6fe9102fabd1; no OrderSend added to it.
- No full application rebuild repeated for this isolated research update; last consolidation build results remain recorded separately. New files are outside active app imports/public assets.
- **NOT performed:** MetaEditor compilation, MT5 Strategy Tester run, actual historical-data/cost replay, provider/model inference, broker demo order or current-account profit test. The new MQ5 cannot initialize outside MQL_TESTER and has a second guard immediately before its sole OrderSend. No claim that uncompiled source works in a real terminal.
- Profitable academic/simulation results are reported only with scope/limitations; no tested edge, win rate, profit, institutional HFT capability or copied vendor strategy is asserted.
- All work is added to existing PR #1 for owner merge into main. No automatic merge/production promotion or extra permanent branch. Source commit IDs are in GitHub history; verify main after merging.
