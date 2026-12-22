import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { CBMark, CBPageFrame } from "@/components/cb/shared";
import { memberFetch } from "@/components/cb/SiteAuth";

export const Route = createFileRoute("/payment/callback")({
  head: () => ({ meta: [{ title: "Payment Verification — Coyn Booster" }] }),
  component: PaymentCallbackPage,
});

function PaymentCallbackPage() {
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying");
  const [message, setMessage] = useState("Verifying your Paystack ZAR payment...");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) {
      setStatus("error");
      setMessage("No Paystack payment reference was found in the callback URL.");
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await memberFetch("/api/cb/billing/verify", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ reference }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Payment verification failed.");
        if (active) {
          setStatus("success");
          setMessage("Payment confirmed! Your account has been upgraded to Coyn Booster Pro.");
        }
      } catch (err) {
        if (active) {
          setStatus("error");
          setMessage(err instanceof Error ? err.message : "Could not verify payment.");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <CBPageFrame className="bg-[#050507]">
      <main className="mx-auto grid min-h-screen max-w-md place-items-center px-4 py-12">
        <section className="w-full rounded-3xl border border-red-500/30 bg-[#0d0d11] p-7 text-center shadow-[0_24px_80px_-30px_rgba(220,38,38,0.45)]">
          <div className="mx-auto mb-4 flex justify-center">
            <CBMark />
          </div>
          {status === "verifying" && (
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-red-400" />
          )}
          {status === "success" && (
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
          )}
          {status === "error" && (
            <ShieldAlert className="mx-auto h-10 w-10 text-red-400" />
          )}
          <h1 className="mt-4 font-display text-2xl font-bold text-white">
            {status === "verifying"
              ? "Confirming Payment"
              : status === "success"
                ? "Welcome to Pro!"
                : "Payment Not Confirmed"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-300">{message}</p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              to="/home"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-red-600 px-5 text-sm font-bold text-white transition hover:bg-red-500"
            >
              Open Robot Dashboard
            </Link>
          </div>
        </section>
      </main>
    </CBPageFrame>
  );
}
