import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../../integrations/supabase/client";

const AuthContext = createContext<{ user: User | null; loading: boolean; refresh: () => Promise<void> }>({ user: null, loading: true, refresh: async () => {} });
export function SiteAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error) {
        // Transient network/server errors (e.g. token refresh on returning to tab) must not sign out a local session.
        const { data: local } = await supabase.auth.getSession();
        setUser((prev) => prev ?? local.session?.user ?? null);
      } else {
        setUser(data.user);
      }
    } catch {
      const { data: local } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
      setUser((prev) => prev ?? local.session?.user ?? null);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (active && data.session?.user) { setUser(data.session.user); setLoading(false); }
    }).catch(() => {});
    void refresh();
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUser = session?.user ?? null;
      setUser((prev) => (prev?.id && nextUser?.id && prev.id === nextUser.id ? prev : nextUser));
      setLoading(false);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);
  const [paused, setPaused] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState(
    "Coyn Booster is currently under construction. We will be back shortly.",
  );
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const status = await fetch("/api/cb/site/availability").then((r) => r.json());
        if (active && typeof status.maintenanceMessage === "string" && status.maintenanceMessage.trim()) {
          setMaintenanceMessage(status.maintenanceMessage);
        }
        let exempt = false;
        if (status.maintenance && user) {
          const res = await memberFetch("/api/cb/account/access");
          const access = await res.json();
          const isAdmin = res.ok && ["owner", "admin"].includes(access.role);
          const isProAllowed = res.ok && status.maintenanceAllowPro === true && access.tier === "pro";
          exempt = isAdmin || isProAllowed;
        }
        if (active) setPaused(status.maintenance === true && !exempt);
      } catch { /* Server-side APIs independently enforce availability. */ }
    }
    void check(); const timer = window.setInterval(() => void check(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [user?.id]);
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  const authPath = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password", "/cb-control-10111-no-access", "/payment/callback"].some((p) => path.startsWith(p));
  return (
    <AuthContext.Provider value={{ user, loading, refresh }}>
      {paused && !authPath ? (
        <main style={{ minHeight: "100vh", background: "#050507", color: "white", display: "grid", placeItems: "center", padding: 24, fontFamily: "system-ui" }}>
          <section style={{ maxWidth: 460, width: "100%", borderRadius: 24, border: "1px solid rgba(239,68,68,0.35)", background: "#0d0d11", padding: 32, textAlign: "center" }}>
            <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.18em", color: "#f87171", textTransform: "uppercase" }}>Under Construction</p>
            <h1 style={{ marginTop: 10, fontSize: 26, fontWeight: 800 }}>We&apos;ll be back shortly</h1>
            <p style={{ marginTop: 12, fontSize: 14, lineHeight: 1.6, color: "#a1a1aa" }}>{maintenanceMessage}</p>
            <a href="/sign-in" style={{ display: "inline-block", marginTop: 22, padding: "10px 20px", borderRadius: 12, border: "1px solid rgba(239,68,68,0.45)", color: "#fca5a5", textDecoration: "none", fontSize: 13, fontWeight: 700 }}>
              Admin / Pro Sign In
            </a>
          </section>
        </main>
      ) : children}
    </AuthContext.Provider>
  );
}
export const useSiteAuth = () => useContext(AuthContext);

export async function memberFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const headers = new Headers(init.headers);
  if (data.session?.access_token) headers.set("authorization", `Bearer ${data.session.access_token}`);
  return fetch(input, { ...init, headers, credentials: "same-origin" });
}

export async function siteLandingPath(): Promise<"/home"> {
  return "/home";
}
