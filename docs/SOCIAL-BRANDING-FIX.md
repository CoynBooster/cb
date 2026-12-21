# Shared-link branding fix

Root metadata previously had og:title=CB and Twitter card type, but no explicit og:image/twitter:image. This allows missing/fallback social imagery and does not displace a service's cached older EazyXPro preview. Actual third-party cache contents were not inspected.

Added public 1200x630 PNG `coyn-booster-social-v1.png`, composed from the EXACT approved `coyn-booster-mark.svg` metallic coin (unchanged), black background and Coyn Booster text. Explicit absolute HTTPS Open Graph/Twitter image/title/site metadata, dimensions/type/alt text. Apple touch icon and favicon.ico now derive from approved mark; touch icon reference versioned. Manifest name and robots/sitemap origins corrected from old brand/domain to current. Existing website/account/trading/token code is not changed by this branding increment.

Generated PNGs using isolated @resvg/resvg-js tooling and ICO using Pillow; no new production dependencies or package/lock changes. Asset inventory and historical dedup hash mapping updated. Tests validate metadata and PNG dimensions; built-server smoke verifies SSR og:image and actual PNG content-type/status. Provider/social-app link cache refresh cannot be asserted from a successful build. Existing messages may retain old thumbnails; new versioned image URL helps fresh scrapes, not guaranteed cache eviction. Never promise every messenger updates immediately.

This fix is appended to existing PR #2 so it retains the directly deployed worker changes. Merge that PR to align main. Published source hash/deployment/browser outcome recorded in PR. No rebuild/deployment was made merely to back up source in the prior turn; this turn's new branding request authorizes build/verification/release of this actual fix.
