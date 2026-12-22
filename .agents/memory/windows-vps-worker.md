---
name: Coyn Booster Windows VPS worker
description: Owner-confirmed deployment facts and safety constraints for the installed MT5 monitoring and execution worker.
---

- The owner's execution host is a Windows Server 2025 VPS, not their phone or personal computer. It runs desktop MT5 logged into one Exness demo account, Python 3.14, the official MetaTrader5 Python connector, and Coyn Booster's outbound Python worker.
- The installed worker lives under `%LOCALAPPDATA%\CoynBoosterOutbound`, with application scripts, a Python environment, configuration, a Windows-user-encrypted worker credential, and durable state journals.
- **Never delete this installation directory, reset its journals, rotate its credentials, or rerun installation blindly.**
  - **Why:** The working worker setup and journals are needed to preserve the live demo-account connection and its command/order/risk history.
  - **How to apply:** Inspect the installed worker, its active process, current deployment version, and fresh reports before changing its setup.
- The worker was previously observed reporting `MT5=connected`, matching the demo account/balance/equity and fresh XAUUSD quotes, plus read-only checks. An evaluation returned `WAIT · NO_SIGNAL`; no broker order has been verified. Later the site reported it offline and warned about a bounded-scan worker update.
  - **Why:** The historical successful connection is not proof the current installed and deployed versions still match or that order execution works.
  - **How to apply:** Before changing credentials, verify the installed worker version, active process, deployed backend version, and latest reports.
- The installed chart `.mq5` is monitoring-only. The Python worker is the intended execution path; do not run competing execution controllers.
- The owner confirmed XAUUSD round-trip commission is $7 per lot. Do not apply that fee to BTC or historical years without evidence.
- The latest trade-decision requirement is deterministic logic with no AI API key. Keep demo-only restrictions until separately authorized. The documented historical strategy sample lost money; do not describe it as profitable.
- Disconnecting Remote Desktop is not the same as signing out of Windows. Automatic startup and recovery have not been verified.
- The owner accesses the Windows VPS over Remote Desktop **from a phone**, where long multi-line PowerShell pastes get corrupted.
  - **Why:** Long clipboard pastes drop/merge characters in mobile RDP clients.
  - **How to apply:** Prefer browser downloads or short, one-at-a-time commands targeting the installed `%LOCALAPPDATA%\CoynBoosterOutbound\app` directory; state clearly whether each action is installation, connection verification, or an actual demo order.
- Replit/Render host the website and backend, Supabase holds authentication and database data, and the Windows VPS runs MT5 and the worker. Values configured in Render are not automatically available to the Replit development environment; never copy credentials into source or chat.
  - **Why:** Each host has a separate environment and the existing user data and VPS installation must remain intact.
  - **How to apply:** Reuse the existing Supabase project and configure Replit Secrets only when the owner chooses to do so; do not create a replacement database or alter the VPS as part of website setup.
