import { useEffect, useState } from "react";
import { memberFetch } from "./SiteAuth";
type Member = { id: string; email?: string; createdAt: string; bannedUntil?: string; owner: boolean; admin?: boolean };
export function OwnerManagement() {
  const [members, setMembers] = useState<Member[]>([]), [page, setPage] = useState(1), [total, setTotal] = useState(0);
  const [maintenance, setMaintenance] = useState(false), [message, setMessage] = useState(""), [email, setEmail] = useState("");
  const [canDelegate, setCanDelegate] = useState(false);
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const [a, b] = await Promise.all([memberFetch(`/api/cb/owner/members?page=${page}`), memberFetch("/api/cb/owner/maintenance")]);
      const [users, setting] = await Promise.all([a.json(), b.json()]);
      if (!a.ok || !b.ok) throw new Error(users.error || setting.error || "Owner data unavailable.");
      setMembers(users.members); setCanDelegate(users.canDelegate === true); setTotal(users.total ?? users.members.length); setMaintenance(setting.maintenance);
    } catch (err) { setMessage(err instanceof Error ? err.message : "Owner data unavailable."); }
  }
  useEffect(() => { void load(); }, [page]);
  async function action(url: string, method: string, body: object) {
    setBusy(true); setMessage("");
    try { const res = await memberFetch(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const data = await res.json(); if (!res.ok) throw new Error(data.error || "Update failed."); setMessage("Update confirmed."); await load(); }
    catch (err) { setMessage(err instanceof Error ? err.message : "Update failed."); } finally { setBusy(false); }
  }
  return <section className="mt-6 grid gap-6 text-sm">
    <div className="rounded-xl border border-white/20 p-5"><h2 className="text-lg font-semibold">Website availability</h2><p className="my-3 text-zinc-300">{maintenance ? "Paused: ordinary members are blocked from workspace APIs." : "Open to members."} Verified owners retain access. This does not stop an independently running MT5 terminal.</p><button disabled={busy} className="rounded-lg border border-emerald-500 p-3" onClick={() => { if (window.confirm(maintenance ? "Reopen the website?" : "Pause the website for ordinary members? This does not stop MT5 positions.")) void action("/api/cb/owner/maintenance", "PATCH", { maintenance: !maintenance }); }}>{maintenance ? "Reopen website" : "Pause website"}</button></div>
    <div className="rounded-xl border border-white/15 bg-black/30 p-5"><h2 className="text-lg font-semibold text-white">Members · {total}</h2><form className="my-4 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); void action("/api/cb/owner/invite", "POST", { email }); }}><input aria-label="Invite member email" required type="email" className="min-w-0 flex-1 rounded-xl border border-white/20 bg-black p-3 text-white outline-none focus:border-red-500" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Member email" /><button disabled={busy} className="rounded-xl bg-red-600 px-4 py-3 font-bold text-white transition hover:bg-red-500 disabled:opacity-50">Invite member</button></form><p className="mb-4 text-xs text-zinc-400">Invitations depend on configured email delivery. Suspension is reversible; records are preserved. Permanent deletion is not offered here.</p>
      <ul className="grid gap-3">{members.map((member) => { const suspended = Boolean(member.bannedUntil && Date.parse(member.bannedUntil) > Date.now()); return <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-3"><span className="break-all">{member.email || member.id}{member.owner ? " · Owner" : suspended ? " · Suspended" : " · Member"}</span>{canDelegate && !member.owner && <button disabled={busy} className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20" onClick={() => { if (window.confirm(`${member.admin ? "Remove" : "Grant"} administrator access for this member? Administrators can manage members and pause the website.`)) void action(`/api/cb/owner/roles/${member.id}`, "PATCH", { admin: !member.admin }); }}>{member.admin ? "Remove admin" : "Make admin"}</button>}{!member.owner && <button disabled={busy} className="rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-red-500/40" onClick={() => { if (window.confirm(`${suspended ? "Restore" : "Suspend"} this member's website access?`)) void action(`/api/cb/owner/members/${member.id}`, "PATCH", { suspended: !suspended }); }}>{suspended ? "Restore access" : "Suspend access"}</button>}</li>; })}</ul><div className="mt-4 flex gap-4"><button disabled={page <= 1 || busy} onClick={() => setPage((p) => p - 1)}>Previous</button><span>Page {page}</span><button disabled={page * 50 >= total || busy} onClick={() => setPage((p) => p + 1)}>Next</button></div>
    </div><p role="status" className="text-red-200">{message}</p>
  </section>;
}
