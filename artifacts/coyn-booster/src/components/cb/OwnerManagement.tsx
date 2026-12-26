import { useEffect, useState } from "react";
import { AdminHelpTip } from "./AdminHelpTip";
import { memberFetch } from "./SiteAuth";

type Member = {
  id: string;
  email?: string;
  createdAt: string;
  bannedUntil?: string;
  owner: boolean;
  admin?: boolean;
  tier?: "free" | "pro";
};

type SiteControlState = {
  maintenance: boolean;
  maintenanceAllowPro: boolean;
  maintenanceMessage: string;
  subscriptionsPaused: boolean;
  freeTrialEnabled: boolean;
  freeTrialMinutes: number;
  freeTrialCooldownHours: number;
};

export function OwnerManagement({ view = "all" }: { view?: "all" | "users" | "website" | "subscriptions" }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [controls, setControls] = useState<SiteControlState>({
    maintenance: false,
    maintenanceAllowPro: false,
    maintenanceMessage: "Coyn Booster is currently under construction. We will be back shortly.",
    subscriptionsPaused: false,
    freeTrialEnabled: true,
    freeTrialMinutes: 60,
    freeTrialCooldownHours: 5,
  });
  const [messageDraft, setMessageDraft] = useState(
    "Coyn Booster is currently under construction. We will be back shortly.",
  );
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [canDelegate, setCanDelegate] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [a, b] = await Promise.all([
        memberFetch(`/api/cb/owner/members?page=${page}`),
        memberFetch("/api/cb/owner/maintenance"),
      ]);
      const [users, setting] = await Promise.all([a.json(), b.json()]);
      if (!a.ok || !b.ok) throw new Error(users.error || setting.error || "Owner data unavailable.");
      setMembers(users.members);
      setCanDelegate(users.canDelegate === true);
      setTotal(users.total ?? users.members.length);
      setControls({
        maintenance: setting.maintenance === true,
        maintenanceAllowPro: setting.maintenanceAllowPro === true,
        maintenanceMessage:
          setting.maintenanceMessage ||
          "Coyn Booster is currently under construction. We will be back shortly.",
        subscriptionsPaused: setting.subscriptionsPaused === true,
        freeTrialEnabled: setting.freeTrialEnabled !== false,
        freeTrialMinutes: Number(setting.freeTrialMinutes) || 60,
        freeTrialCooldownHours: Number(setting.freeTrialCooldownHours) || 5,
      });
      setMessageDraft(
        setting.maintenanceMessage ||
          "Coyn Booster is currently under construction. We will be back shortly.",
      );
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Owner data unavailable.");
    }
  }

  useEffect(() => {
    void load();
  }, [page]);

  async function action(url: string, method: string, body: object) {
    setBusy(true);
    setMessage("");
    try {
      const res = await memberFetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      setMessage("Saved successfully.");
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusy(false);
    }
  }

  const showWebsite = view === "all" || view === "website";
  const showSubscriptions = view === "all" || view === "subscriptions";
  const showUsers = view === "all" || view === "users";

  return (
    <section className="mt-4 grid gap-6 text-sm">
      {/* Website Availability & Under Construction */}
      {showWebsite && (
        <div className="rounded-2xl border border-red-500/25 bg-black/40 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white">Website Availability (Under Construction)</h2>
                <AdminHelpTip
                  title="Website Availability"
                  whatItDoes="Pauses public member access to the website when you are doing maintenance or updates."
                  whatItControls="Whether normal visitors and Free/Pro members can open the trading workspace, plus the notice they see."
                  whenChanged="Takes effect immediately on the next page load. Administrators always keep access so you are never locked out."
                />
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {controls.maintenance
                  ? controls.maintenanceAllowPro
                    ? "Paused for Free users — Admins and Pro members can still use the website."
                    : "Paused for everyone — only Admins can access the website."
                  : "Website is live and open to all users."}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void action("/api/cb/owner/maintenance", "PATCH", {
                  maintenance: !controls.maintenance,
                })
              }
              className={`min-h-10 rounded-xl px-4 text-xs font-bold text-white transition disabled:opacity-50 ${
                controls.maintenance
                  ? "bg-emerald-600 hover:bg-emerald-500"
                  : "bg-red-600 hover:bg-red-500"
              }`}
            >
              {controls.maintenance ? "Reopen Website" : "Turn Off Website"}
            </button>
          </div>

          <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-200">
            <input
              type="checkbox"
              disabled={busy}
              checked={controls.maintenanceAllowPro}
              onChange={(e) =>
                void action("/api/cb/owner/maintenance", "PATCH", {
                  maintenanceAllowPro: e.target.checked,
                })
              }
              className="h-4 w-4 accent-red-600"
            />
            <span>
              Allow <strong>Pro members</strong> to keep using the website while Under Construction is ON (uncheck to lock out everyone except Admins)
            </span>
          </label>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              maxLength={280}
              value={messageDraft}
              onChange={(e) => setMessageDraft(e.target.value)}
              placeholder="Under construction message shown to visitors..."
              className="h-10 flex-1 rounded-xl border border-white/15 bg-black px-3 text-xs text-white outline-none focus:border-red-500"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void action("/api/cb/owner/maintenance", "PATCH", {
                  maintenanceMessage: messageDraft,
                })
              }
              className="min-h-10 rounded-xl border border-white/15 bg-white/[0.05] px-4 text-xs font-semibold text-white transition hover:border-red-500/50"
            >
              Save Message
            </button>
          </div>
        </div>
      )}

      {/* Subscriptions & Free Trial Controls */}
      {showSubscriptions && (
        <div className="rounded-2xl border border-white/15 bg-black/40 p-5">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-white">Subscriptions &amp; Free Trial Controls</h2>
            <AdminHelpTip
              title="Subscriptions & Free Trial"
              whatItDoes="Controls whether new clients can purchase Paystack plans or run the 60-minute Free Trial."
              whatItControls="Paystack ZAR checkout availability and the free trial credit timer for non-Pro accounts."
              whenChanged="Pausing subscriptions hides checkout buttons without cancelling existing Pro users. Turning Free Trial OFF requires Free users to upgrade."
            />
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            Pause Paystack Pro checkouts anytime, or turn the 60-minute Free Trial (with 5-hour automatic reset) ON or OFF.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div>
                <p className="text-xs font-bold text-white">Paystack Subscriptions</p>
                <p className="text-[11px] text-zinc-400">
                  {controls.subscriptionsPaused ? "Paused (new checkouts blocked)" : "Active (ZAR checkout open)"}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void action("/api/cb/owner/maintenance", "PATCH", {
                    subscriptionsPaused: !controls.subscriptionsPaused,
                  })
                }
                className={`rounded-lg px-3 py-2 text-xs font-bold text-white ${
                  controls.subscriptionsPaused ? "bg-emerald-600" : "bg-red-600"
                }`}
              >
                {controls.subscriptionsPaused ? "Resume" : "Pause"}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
              <div>
                <p className="text-xs font-bold text-white">Free Trial ({controls.freeTrialMinutes}m / {controls.freeTrialCooldownHours}h reset)</p>
                <p className="text-[11px] text-zinc-400">
                  {controls.freeTrialEnabled ? "ON — Free users get 1h cumulative runtime, then 5h reset" : "OFF — Free users must upgrade to Pro"}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void action("/api/cb/owner/maintenance", "PATCH", {
                    freeTrialEnabled: !controls.freeTrialEnabled,
                  })
                }
                className={`rounded-lg px-3 py-2 text-xs font-bold text-white ${
                  controls.freeTrialEnabled ? "bg-red-600" : "bg-emerald-600"
                }`}
              >
                {controls.freeTrialEnabled ? "Turn OFF" : "Turn ON"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Members: Pro / Free / Ban / Unban / Admin */}
      {showUsers && (
      <div className="rounded-2xl border border-white/15 bg-black/30 p-5">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-white">Members · {total}</h2>
          <AdminHelpTip
            title="Member Accounts & Roles"
            whatItDoes="Lists registered Supabase users and lets you invite new members or manage their access."
            whatItControls="Pro vs Free tier, Admin delegation (for owners), and account ban/unban status."
            whenChanged="Role or tier updates save immediately in Supabase. Banned users are blocked from signing in until unbanned."
          />
        </div>
        <form
          className="my-4 flex flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void action("/api/cb/owner/invite", "POST", { email });
          }}
        >
          <input
            aria-label="Invite member email"
            required
            type="email"
            className="min-w-0 flex-1 rounded-xl border border-white/20 bg-black p-3 text-white outline-none focus:border-red-500"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Invite member by email"
          />
          <button
            disabled={busy}
            className="rounded-xl bg-red-600 px-4 py-3 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
          >
            Invite member
          </button>
        </form>

        <ul className="grid gap-3">
          {members.map((member) => {
            const suspended = Boolean(
              member.bannedUntil && Date.parse(member.bannedUntil) > Date.now(),
            );
            const isPro = member.tier === "pro";
            return (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-3"
              >
                <div className="min-w-0">
                  <span className="break-all font-medium text-white">
                    {member.email || member.id}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold uppercase">
                    {member.owner ? (
                      <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-red-300">Owner</span>
                    ) : member.admin ? (
                      <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-red-300">Admin</span>
                    ) : isPro ? (
                      <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-300">Pro</span>
                    ) : (
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-zinc-300">Free</span>
                    )}
                    {suspended && (
                      <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-300">Banned</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!member.owner && !member.admin && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void action(`/api/cb/owner/members/${member.id}/plan`, "PATCH", {
                          tier: isPro ? "free" : "pro",
                        })
                      }
                      className={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                        isPro
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                      }`}
                    >
                      {isPro ? "Downgrade to Free" : "Give Pro"}
                    </button>
                  )}

                  {canDelegate && !member.owner && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20"
                      onClick={() => {
                        if (
                          window.confirm(
                            `${member.admin ? "Remove" : "Grant"} administrator access for this member?`,
                          )
                        ) {
                          void action(`/api/cb/owner/roles/${member.id}`, "PATCH", {
                            admin: !member.admin,
                          });
                        }
                      }}
                    >
                      {member.admin ? "Remove Admin" : "Make Admin"}
                    </button>
                  )}

                  {!member.owner && (
                    <button
                      type="button"
                      disabled={busy}
                      className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-red-500/40"
                      onClick={() => {
                        if (
                          window.confirm(
                            `${suspended ? "Unban and restore" : "Ban"} this member's website access?`,
                          )
                        ) {
                          void action(`/api/cb/owner/members/${member.id}`, "PATCH", {
                            suspended: !suspended,
                          });
                        }
                      }}
                    >
                      {suspended ? "Unban" : "Ban"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex items-center gap-4 text-xs text-zinc-400">
          <button disabled={page <= 1 || busy} onClick={() => setPage((p) => p - 1)}>
            Previous
          </button>
          <span>Page {page}</span>
          <button disabled={page * 50 >= total || busy} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      </div>
      )}

      {message && (
        <p role="status" className="rounded-xl border border-red-500/35 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
          {message}
        </p>
      )}
    </section>
  );
}
