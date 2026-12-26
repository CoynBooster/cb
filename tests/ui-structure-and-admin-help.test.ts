import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("client navigation exposes Dashboard, Certificates, Plans, Support, and Account without duplicate certificate cards", () => {
  const member = read("artifacts/coyn-booster/src/components/cb/MemberWorkspace.tsx");
  const navBlock = member.split("const navItems = [")[1].split("] as const")[0];
  for (const label of ["Dashboard", "Certificates", "Plans", "Support", "Account"]) {
    assert.ok(navBlock.includes(`label: "${label}"`), `missing nav item ${label}`);
  }
  assert.equal((member.match(/section === "certificates"/g) || []).length, 1);
  assert.ok(member.includes("Account Nickname"));
  assert.ok(member.includes("Search Server"));
  assert.ok(member.includes("Free Margin"));
  assert.ok(member.includes("One Coyn Booster bot"));
  assert.ok(!member.includes("showCertGallery"));
});

test("TickwireAccounts hides raw webhook diagnostics on client dashboard by default", () => {
  const tickwire = read("artifacts/coyn-booster/src/components/cb/TickwireAccounts.tsx");
  assert.ok(tickwire.includes("showDiagnostics = false"));
  assert.ok(tickwire.includes("{showDiagnostics && ("));
  assert.ok(tickwire.includes("Reveal account number"));
});

test("Admin Portal separates administration sections and wires clickable AdminHelpTip popovers", () => {
  const consoleSrc = read("artifacts/coyn-booster/src/components/cb/ControlConsole.tsx");
  const tabsBlock = consoleSrc.split("const tabs = [")[1].split("] as const")[0];
  for (const label of [
    "Overview",
    "Users & Accounts",
    "Subscriptions",
    "The Bot & Policies",
    "Connections & Monitor",
    "Website Config",
    "AI status",
    "Support",
  ]) {
    assert.ok(tabsBlock.includes(`label: "${label}"`), `missing admin tab ${label}`);
  }
  assert.ok(consoleSrc.includes("Open Client Dashboard"));
  const helpCount = (consoleSrc.match(/<AdminHelpTip/g) || []).length;
  assert.ok(helpCount >= 10, `expected at least 10 AdminHelpTip popovers, found ${helpCount}`);

  const tip = read("artifacts/coyn-booster/src/components/cb/AdminHelpTip.tsx");
  assert.ok(tip.includes("What it does"));
  assert.ok(tip.includes("What it controls"));
  assert.ok(tip.includes("When changed"));
});
