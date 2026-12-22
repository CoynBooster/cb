import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../integrations/supabase/client";

const AuthContext = createContext<{ user: User | null; loading: boolean; refresh: () => Promise<void> }>({ user: null, loading: true, refresh: async () => {} });
export function SiteAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    try { const { data, error } = await supabase.auth.getUser(); setUser(error ? null : data.user); }
    catch { setUser(null); }
    finally { setLoading(false); }
  }
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && data.session?.user) { setUser(data.session.user); setLoading(false); }
    }).catch(() => {});
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) { setUser(session?.user ?? null); setLoading(false); }
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const status = await fetch("/api/cb/site/availability").then((r) => r.json());
        let exempt = false;
        if (status.maintenance && user) { const res = await memberFetch("/api/cb/account/access"); const access = await res.json(); exempt = res.ok && ["owner", "admin"].includes(access.role); }
        if (active) setPaused(status.maintenance === true && !exempt);
      } catch { /* Server-side APIs independently enforce availability. */ }
    }
    void check(); const timer = window.setInterval(() => void check(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user?.id]);
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  const authPath = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/cb-control-10111-no-access"].some((p) => path.startsWith(p));
  return <AuthContext.Provider value={{ user, loading, refresh }}>{paused && !authPath ? <main style={{ minHeight: "100vh", background: "#050507", color: "white", padding: 32, fontFamily: "system-ui" }}><h1>We’ll be back shortly</h1><p>Coyn Booster is temporarily paused for maintenance.</p><a href="/sign-in" style={{ color: "#f87171" }}>Owner sign in</a></main> : children}</AuthContext.Provider>;
}
export const useSiteAuth = () => useContext(AuthContext);

export async function memberFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session?.access_token) headers.set("authorization", `Bearer ${data.session.access_token}`);
  return fetch(input, { ...init, headers, credentials: "same-origin" });
}

export async function siteLandingPath(): Promise<"/home" | "/cb-control-10111-no-access"> {
  try {
    const response = await memberFetch("/api/cb/account/access");
    const data = await response.json();
    if (response.ok && ["owner", "admin"].includes(data.role)) return "/cb-control-10111-no-access";
  } catch { /* No privileged assumption when verification is unavailable. */ }
  return "/home";
}
