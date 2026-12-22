import { siteLandingPath } from "./SiteAuth";
import { AnimatedMascot } from "./AnimatedMascot";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";

export function SiteAuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const navigate = useNavigate();
  const signup = mode === "sign-up";
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [name, setName] = useState(""); const [busy, setBusy] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [signupSuccess, setSignupSuccess] = useState(false);
  const [googleAuthUrl, setGoogleAuthUrl] = useState("");
  const [error, setError] = useState(""); const [message, setMessage] = useState("");
  const [googleEnabled, setGoogleEnabled] = useState(false);
  useEffect(() => { let active = true; fetch("/api/cb/auth/settings").then((r) => r.json()).then((value) => { if (active) setGoogleEnabled(value.googleEnabled === true); }).catch(() => {}); return () => { active = false; }; }, []);
  const [inIframe, setInIframe] = useState(false);
  useEffect(() => {
    try {
      setInIframe(window.self !== window.top);
    } catch {
      setInIframe(true);
    }
  }, []);
  async function google() {
    if (signup && !acceptedTerms) {
      setError("Please agree to the Terms & Conditions and Refund Policy before creating your account.");
      return;
    }
    setBusy(true); setError(""); setMessage(""); setGoogleAuthUrl("");
    try {
      const redirectTo = `${window.location.origin}/home`;
      if (inIframe) {
        // Open tab synchronously inside the click gesture so mobile browsers do not block it
        const popup = window.open("about:blank", "_blank", "noopener,noreferrer");
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo, skipBrowserRedirect: true },
        });
        if (error) { popup?.close(); throw error; }
        if (!data?.url) { popup?.close(); throw new Error("Google sign-in URL was not returned."); }
        if (popup) {
          popup.location.href = data.url;
          setMessage("Google sign-in opened in a new tab. Finish signing in there to open Coyn Booster.");
        } else {
          setGoogleAuthUrl(data.url);
          setMessage("Tap the button below to continue with Google in a new tab.");
        }
        setBusy(false);
        return;
      }
      const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
      if (error) throw error;
    } catch (error) { setError(error instanceof Error ? error.message : "Google sign-in is unavailable."); setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (signup && !acceptedTerms) {
      setError("Please agree to the Terms & Conditions and Refund Policy before creating your account.");
      return;
    }
    setBusy(true); setError(""); setMessage("");
    try {
      const result = signup
        ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() }, emailRedirectTo: `${window.location.origin}/home` } })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      setPassword("");
      if (signup) setSignupSuccess(true);
      if (result.data.session) await navigate({ to: await siteLandingPath(), replace: true });
      else setMessage("Your account was created. Check your email to finish signing in; email confirmation is currently required by the authentication service.");
    } catch (err) { setError(err instanceof Error ? err.message : "Authentication could not be completed. Please retry."); }
    finally { setBusy(false); }
  }
  const input = "h-12 w-full rounded-xl border border-white/15 bg-[#050507] px-3.5 text-base text-white outline-none transition focus:border-red-500";
  return <div className="flex w-full max-w-md flex-col items-center gap-4">
    <AnimatedMascot variant={signupSuccess ? "signup-success" : signup ? "signup" : "signin"} />
    <section className="w-full rounded-3xl border border-red-500/25 bg-[#0d0d11] p-6 shadow-[0_24px_70px_-36px_rgba(220,38,38,0.4)] sm:p-8">
    <p className="mb-5 text-sm leading-6 text-zinc-400">{signup ? "Create your Coyn Booster account in a few simple steps." : "Welcome back. Use your website account—not your MT5 password."}</p>
    <button type="button" onClick={() => void google()} disabled={busy || !googleEnabled} className="mb-2 min-h-12 w-full rounded-lg border border-white/20 bg-white/5 p-3 font-semibold text-white disabled:opacity-50"><svg aria-hidden="true" viewBox="0 0 48 48" width="22" height="22" style={{ display: "inline-block", verticalAlign: "middle", marginRight: 10 }}><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.9 6.1-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20.4 20.4 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12.2 12.2 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.6 19.6 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z"/></svg>Continue with Google</button>
    {googleAuthUrl && (
      <a
        href={googleAuthUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mb-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200"
      >
        Open Google Sign-In →
      </a>
    )}
    {!googleEnabled && <p className="mb-4 text-center text-xs text-zinc-500">Google sign-in is awaiting provider setup. Email login is available below.</p>}
    <p className="my-4 text-center text-xs text-zinc-500">or continue with email</p>
    <form onSubmit={submit} className="grid gap-4">
      {signup && <label className="grid gap-2 text-sm text-zinc-300">Display name<input className={input} required maxLength={48} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>}
      <label className="grid gap-2 text-sm text-zinc-300">Email<input className={input} required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
      <label className="grid gap-2 text-sm text-zinc-300">Password<input className={input} required type="password" minLength={signup ? 12 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={signup ? "new-password" : "current-password"} /></label>
      {signup && <p className="text-xs text-zinc-500">Use at least 12 characters. Never use your broker or VPS password.</p>}
      {signup && (
        <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-zinc-300">
          <input
            type="checkbox"
            required
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
          />
          <span>
            I agree to the{" "}
            <Link to="/legal/terms" className="font-semibold text-red-400 underline hover:text-red-300">
              Terms &amp; Conditions
            </Link>
            ,{" "}
            <Link to="/legal/refund" className="font-semibold text-red-400 underline hover:text-red-300">
              Refund Policy
            </Link>
            ,{" "}
            <Link to="/legal/privacy" className="font-semibold text-red-400 underline hover:text-red-300">
              Privacy Policy
            </Link>
            , and{" "}
            <Link to="/legal/disclaimer" className="font-semibold text-red-400 underline hover:text-red-300">
              Risk Disclaimer
            </Link>
            .
          </span>
        </label>
      )}
      {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-emerald-400/30 p-3 text-sm text-emerald-200">{message}</p>}
      <button disabled={busy} className="min-h-12 rounded-xl bg-red-600 p-3 font-bold text-white shadow-[0_0_24px_-6px_rgba(239,68,68,0.75)] transition hover:bg-red-500 disabled:opacity-50">{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
    </form>
    <nav className="mt-5 flex flex-wrap justify-between gap-3 text-sm text-red-300">
      <Link to={signup ? "/sign-in" : "/sign-up"}>{signup ? "Already registered? Sign in" : "Create an account"}</Link>
      {!signup && <Link to="/forgot-password">Forgot password?</Link>}
    </nav>
  </section>
  </div>;
}
