/** Presentation ONLY. Namespace identifies configuration, not a provider test. */
export type ModelIdentity = { label: string; mark: "openai" | "claude" | "gemini" | null; badge: string };
export function modelIdentity(model: string | null | undefined): ModelIdentity {
  const id = model?.trim().toLowerCase() || "";
  const provider = id.includes("/") ? id.split("/")[0] : "";
  if (provider === "openai") return { label: "OpenAI", mark: "openai", badge: "GPT" };
  if (provider === "anthropic") return { label: "Anthropic", mark: "claude", badge: "A" };
  if (provider === "google") return { label: "Google", mark: "gemini", badge: "G" };
  if (provider === "x-ai" || provider === "xai") return { label: "xAI", mark: null, badge: "xAI" };
  if (provider === "minimax") return { label: "MiniMax", mark: null, badge: "M" };
  // Gateway custom aliases don't independently establish an upstream provider.
  return { label: id ? "Gateway model" : "Not configured", mark: null, badge: "AI" };
}
