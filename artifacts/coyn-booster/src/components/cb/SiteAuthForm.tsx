import { siteLandingPath } from "./SiteAuth";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Cpu, Eye, EyeOff, Lock, Mail, ShieldCheck, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export function SiteAuthForm({ mode: initialMode, embedded = false }: { mode: "sign-in" | "sign-up"; embedded?: boolean }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"sign-in" | "sign-up">(initialMode);
  useEffect(() => { setMode(initialMode); }, [initialMode]);
  const signup = mode === "sign-up";
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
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
  const input = "h-12 w-full rounded-xl border border-sky-400/20 bg-[#040c18]/90 px-3.5 text-base text-white placeholder:text-slate-500 outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20";
  return <div className="flex w-full max-w-md flex-col items-center gap-5">
    {!embedded && (
      <div className="flex flex-col items-center gap-2">
        <img
          src={`${import.meta.env.BASE_URL}coyn-booster-logo-blue.svg`}
          alt="Coyn Booster"
          className="h-20 w-20 rounded-2xl shadow-[0_14px_38px_-8px_rgba(56,189,248,0.45)]"
        />
        {signupSuccess && <p className="rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-xs font-semibold text-sky-200">Welcome aboard!</p>}
      </div>
    )}
    <section className="w-full rounded-3xl border border-sky-400/20 bg-[#071324]/90 p-6 shadow-[0_24px_80px_-32px_rgba(14,165,233,0.42)] backdrop-blur-xl sm:p-7">
      {embedded && (
        <div role="tablist" aria-label="Account access" className="mb-5 grid grid-cols-2 rounded-full border border-sky-400/15 bg-[#040b15] p-1">
          <button
            type="button"
            role="tab"
            data-testid="button-create-account"
            aria-selected={signup}
            onClick={() => { setMode("sign-up"); setError(""); setMessage(""); }}
            className={`min-h-10 rounded-full text-sm font-semibold transition ${signup ? "bg-gradient-to-r from-sky-400 to-blue-500 text-[#031020] shadow-[0_0_20px_-4px_rgba(56,189,248,0.75)]" : "text-slate-300 hover:text-white"}`}
          >
            Sign up
          </button>
          <button
            type="button"
            role="tab"
            data-testid="button-public-sign-in"
            aria-selected={!signup}
            onClick={() => { setMode("sign-in"); setError(""); setMessage(""); }}
            className={`min-h-10 rounded-full text-sm font-semibold transition ${!signup ? "bg-gradient-to-r from-sky-400 to-blue-500 text-[#031020] shadow-[0_0_20px_-4px_rgba(56,189,248,0.75)]" : "text-slate-300 hover:text-white"}`}
          >
            Sign in
          </button>
        </div>
      )}
      {!embedded && (
        <p className="mb-5 text-sm leading-6 text-slate-400">{signup ? "Create your Coyn Booster account in a few simple steps." : "Welcome back. Use your website account—not your MT5 password."}</p>
      )}
      <button type="button" onClick={() => void google()} disabled={busy || !googleEnabled} className="mb-2 flex min-h-12 w-full items-center justify-center rounded-xl border border-sky-300/20 bg-white/[0.04] p-3 text-sm font-semibold text-white transition hover:border-sky-400/40 hover:bg-white/[0.08] disabled:opacity-50"><svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20" style={{ display: "inline-block", marginRight: 10 }}><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.9 6.1-14.9Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20.4 20.4 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.6a12.2 12.2 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A19.6 19.6 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z"/></svg>Continue with Google</button>
      {googleAuthUrl && (
        <a
          href={googleAuthUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mb-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-bold text-[#031020] transition hover:bg-sky-300"
        >
          Open Google Sign-In →
        </a>
      )}
      {!googleEnabled && <p className="mb-3 text-center text-xs text-slate-400">Google sign-in is awaiting provider setup. Email login is available below.</p>}
      <p className="my-3.5 text-center text-xs text-slate-500">or continue with email</p>
      <form onSubmit={submit} className="grid gap-3.5">
        {signup && <label className="grid gap-1.5 text-xs font-medium text-slate-300">Display name<input className={input} required maxLength={48} placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>}
        <label className="grid gap-1.5 text-xs font-medium text-slate-300">
          Email
          <span className="relative flex items-center">
            <Mail aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500" />
            <input className={`${input} pl-10`} required type="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </span>
        </label>
        <label className="grid gap-1.5 text-xs font-medium text-slate-300">
          Password
          <span className="relative flex items-center">
            <Lock aria-hidden="true" className="pointer-events-none absolute left-3.5 h-4 w-4 text-slate-500" />
            <input className={`${input} pl-10 pr-11`} required type={showPassword ? "text" : "password"} placeholder="Password" minLength={signup ? 12 : 1} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={signup ? "new-password" : "current-password"} />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((v) => !v)} className="absolute right-3 grid h-8 w-8 place-items-center text-slate-400 hover:text-sky-300">
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </span>
        </label>
        {signup && <p className="text-[11px] leading-5 text-slate-400">Use at least 12 characters. Never use your broker or MT5 password.</p>}
        {signup && (
          <label className="flex items-start gap-2.5 rounded-xl border border-sky-400/15 bg-[#040c18]/70 p-3 text-xs leading-5 text-slate-300">
            <input
              type="checkbox"
              required
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-sky-400"
            />
            <span>
              I agree to the{" "}
              <Link to="/legal/terms" className="font-semibold text-sky-300 underline hover:text-sky-200">
                Terms &amp; Conditions
              </Link>
              ,{" "}
              <Link to="/legal/refund" className="font-semibold text-sky-300 underline hover:text-sky-200">
                Refund Policy
              </Link>
              ,{" "}
              <Link to="/legal/privacy" className="font-semibold text-sky-300 underline hover:text-sky-200">
                Privacy Policy
              </Link>
              , and{" "}
              <Link to="/legal/disclaimer" className="font-semibold text-sky-300 underline hover:text-sky-200">
                Risk Disclaimer
              </Link>
              .
            </span>
          </label>
        )}
        {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
        {message && <p role="status" className="rounded-lg border border-sky-400/30 bg-sky-500/10 p-3 text-sm text-sky-100">{message}</p>}
        <button disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 via-sky-500 to-blue-600 p-3 text-sm font-bold text-[#031020] shadow-[0_10px_30px_-8px_rgba(56,189,248,0.75)] transition hover:brightness-110 disabled:opacity-50">
          {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
          {!busy && <ArrowRight className="h-4 w-4" />}
        </button>
      </form>
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-sky-400" />Secured</span>
        <span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5 text-sky-400" />AI-powered</span>
        <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-sky-400" />Demo-first MT5</span>
      </div>
      {!embedded && (
        <nav className="mt-5 flex flex-wrap justify-between gap-3 border-t border-white/10 pt-4 text-sm text-sky-300">
          <Link to={signup ? "/sign-in" : "/sign-up"} className="hover:text-sky-200">{signup ? "Already registered? Sign in" : "Create an account"}</Link>
          {!signup && <Link to="/forgot-password" className="hover:text-sky-200">Forgot password?</Link>}
        </nav>
      )}
      {embedded && !signup && (
        <div className="mt-4 text-center">
          <Link to="/forgot-password" className="text-xs font-medium text-sky-300 hover:text-sky-200">Forgot password?</Link>
        </div>
      )}
    </section>
  </div>;
}
