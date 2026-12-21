import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { LogOut, UserRound } from "lucide-react";
import { supabase } from "../../integrations/supabase/client";
import { useSiteAuth } from "./SiteAuth";

/** Shared identity/sign-out control. Never derives authorization from email. */
export function AccountActions({ preview = false }: { preview?: boolean }) {
  const { user } = useSiteAuth();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function signOut() {
    if (preview) { setError("Layout preview: no signed-in session to end."); return; }
    setBusy(true); setError("");
    try {
      const { error: failure } = await supabase.auth.signOut();
      if (failure) throw failure;
      window.location.assign("/");
    } catch { setError("Sign out was not confirmed. Please try again."); }
    finally { setBusy(false); }
  }
  return <details className="cw-account-menu"><summary><UserRound size={17} /><span>Profile</span></summary>
    <div className="cw-account-popover"><strong>{preview ? "Preview account" : user?.user_metadata?.display_name || "Your account"}</strong>
      <p>{preview ? "No real email or session" : user?.email || "Email unavailable"}</p>
      <Link to="/settings" className="cw-secondary cw-full">Settings & profile</Link>
      <button type="button" className="cw-secondary cw-full" disabled={busy} onClick={() => void signOut()}><LogOut size={16} />{busy ? "Signing out…" : "Sign out"}</button>
      {error && <p role="status">{error}</p>}
    </div>
  </details>;
}
