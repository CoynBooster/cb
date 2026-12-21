import { isVerifiedSiteOwner } from "./site-owners";
// Server-side helper for verifying the Supabase bearer token on route handlers.
// Route handlers can't use function middleware, so we do the same JWT check here.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export interface AuthedRequest {
  userId: string;
  supabase: ReturnType<typeof createClient<Database>>;
}

function makeSupabaseFetch(key: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    if (
      (key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) &&
      headers.get("Authorization") === `Bearer ${key}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
}

export async function authenticate(request: Request): Promise<AuthedRequest> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    throw new Response("Unauthorized", { status: 401 });
  }
  const token = authHeader.slice(7);
  if (!token || token.split(".").length !== 3) {
    throw new Response("Unauthorized", { status: 401 });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Response("Server misconfigured", { status: 500 });


  const supabase = createClient<Database>(url, key, {
    global: {
      fetch: makeSupabaseFetch(key),
      headers: { Authorization: `Bearer ${token}` },
    },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user?.id) throw new Response("Unauthorized", { status: 401 });
  if (data.user.banned_until && Date.parse(data.user.banned_until) > Date.now()) {
    throw new Response("Account suspended", { status: 403 });
  }
  // Legacy profile status and current Auth bans are separate: enforce BOTH.
  // Missing/unmigrated legacy schema fails closed, never grants paid access.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles").select("status").eq("id", data.user.id).maybeSingle();
  if (profileError) throw new Response("Legacy account access unavailable", { status: 503 });
  if (!profile || profile.status !== "approved") throw new Response("Account approval required", { status: 403 });

  return { userId: data.user.id as string, supabase };
}

/** Legacy privileged routes fail closed unless the server-verified identity is an authorized owner. */
export async function requireAdmin(auth: AuthedRequest): Promise<void> {
  const { data, error } = await auth.supabase.auth.getUser();
  if (error || !data.user || data.user.id !== auth.userId || !isVerifiedSiteOwner(data.user)) {
    throw new Response("Verified owner access required", { status: 403 });
  }
}

export async function requireApproved(auth: AuthedRequest): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("status")
    .eq("id", auth.userId)
    .maybeSingle();
  if (error) throw new Response("Auth check failed", { status: 500 });
  if (!data || data.status !== "approved") throw new Response("Pending approval", { status: 403 });
}
