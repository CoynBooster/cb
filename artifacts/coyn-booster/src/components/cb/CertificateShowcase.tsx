import { memberFetch } from "./SiteAuth";
import { useEffect, useState } from "react";

type PublicCertificate = { publicationId: string; holderName: string; endedAt: string; sessionId: string; netPnl: number; currency: string; accountMode: string; trades: number; symbol: string };
export function CertificateShowcase() {
  const [records, setRecords] = useState<PublicCertificate[]>([]);
  const [available, setAvailable] = useState(true);
  useEffect(() => {
    let active = true;
    fetch(`${import.meta.env.BASE_URL}api/cb/certificates/public`, { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { if (active) setRecords(data.certificates); })
      .catch(() => { if (active) setAvailable(false); });
    return () => { active = false; };
  }, []);
  const groups = new Map<string, PublicCertificate[]>();
  for (const record of [...records].sort((a, b) => b.endedAt.localeCompare(a.endedAt))) {
    const month = record.endedAt.slice(0, 7);
    groups.set(month, [...(groups.get(month) ?? []), record]);
  }
  // Keep the homepage clean until a migrated, consented public record exists.
  // Never invent examples or render an unavailable legacy feature as live.
  if (!available || records.length === 0) return null;
  return <section aria-labelledby="certificate-showcase" className="mt-12 rounded-2xl border border-white/10 p-5 sm:p-7">
    <h2 id="certificate-showcase" className="text-xl font-bold">Member session showcase</h2>
    <p className="mt-2 text-sm text-zinc-400">Completed ledger-backed session records, shared only with the member's permission. Demo records are labelled; past results do not predict future performance.</p>
    {!records.length && <p className="mt-5 text-sm text-zinc-500">{available ? "No certificates have been shared yet." : "The showcase is temporarily unavailable."}</p>}
    {[...groups].map(([month, certificates]) => <div key={month} className="mt-6"><h3 className="font-semibold">{new Intl.DateTimeFormat("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`))}</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{certificates.map((cert) => <article key={cert.publicationId} className="min-w-0 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
        <p className="text-xs uppercase text-emerald-300">{cert.accountMode} · {cert.endedAt.slice(0, 10)} UTC</p><h4 className="mt-2 break-words font-semibold">{cert.holderName}</h4>
        <p className="mt-2 font-mono text-xl">{cert.netPnl.toFixed(2)} {cert.currency}</p><p className="mt-1 text-xs text-zinc-400">{cert.trades} settled trades · {cert.symbol}</p><p className="mt-3 break-all text-[10px] text-zinc-500">{cert.sessionId}</p>
      </article>)}</div>
    </div>)}
  </section>;
}

export function CertificateConsent({ sessionId, holderName }: { sessionId: string; holderName: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function update(publish: boolean) {
    if (publish && !window.confirm("Publish this completed session, your display name, balances, P&L and trading statistics on the public homepage? Your login number and email remain private. You can withdraw permission at any time.")) return;
    setBusy(true);
    try {
      const res = await memberFetch(`${import.meta.env.BASE_URL}api/cb/certificates/${encodeURIComponent(sessionId)}/publish`, {
        method: publish ? "POST" : "DELETE", credentials: "include", headers: { "Content-Type": "application/json" },
        ...(publish ? { body: JSON.stringify({ consent: true, holderName }) } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sharing could not be updated.");
      setMessage(publish ? "Shared with permission." : "Permission withdrawn; removed from showcase.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Sharing failed."); }
    finally { setBusy(false); }
  }
  return <div className="basis-full text-xs"><div className="flex flex-wrap gap-3"><button disabled={busy} onClick={() => void update(true)} className="rounded border border-white/20 px-3 py-2">Share with permission</button><button disabled={busy} onClick={() => void update(false)} className="rounded border border-white/20 px-3 py-2">Withdraw sharing permission</button></div><p role="status" className="mt-2 text-zinc-400">{message}</p></div>;
}
