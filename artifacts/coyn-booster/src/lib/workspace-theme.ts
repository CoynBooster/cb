/** Non-sensitive appearance preference only; never an account or trading setting. */
export type WorkspaceTheme = "brand" | "blue";
export const WORKSPACE_THEME_KEY = "cb-workspace-theme-v1";
export function normalizeWorkspaceTheme(value: unknown): WorkspaceTheme {
  return value === "blue" ? "blue" : "brand";
}
export function readWorkspaceTheme(storage: Pick<Storage, "getItem">): WorkspaceTheme {
  try { return normalizeWorkspaceTheme(storage.getItem(WORKSPACE_THEME_KEY)); }
  catch { return "brand"; }
}
export function saveWorkspaceTheme(storage: Pick<Storage, "setItem">, theme: WorkspaceTheme): boolean {
  try { storage.setItem(WORKSPACE_THEME_KEY, normalizeWorkspaceTheme(theme)); return true; }
  catch { return false; }
}
