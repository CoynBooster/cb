/** Non-sensitive appearance preference only; never an account or trading setting. */
export type WorkspaceTheme = "brand" | "blue";
export const WORKSPACE_THEME_KEY = "cb-workspace-theme-v2";
export function normalizeWorkspaceTheme(value: unknown): WorkspaceTheme {
  // Strong blue is the confirmed brand standard everywhere; legacy "brand" (red) values migrate to blue.
  void value;
  return "blue";
}
export function readWorkspaceTheme(storage: Pick<Storage, "getItem">): WorkspaceTheme {
  try { return normalizeWorkspaceTheme(storage.getItem(WORKSPACE_THEME_KEY)); }
  catch { return "blue"; }
}
export function saveWorkspaceTheme(storage: Pick<Storage, "setItem">, theme: WorkspaceTheme): boolean {
  try { storage.setItem(WORKSPACE_THEME_KEY, normalizeWorkspaceTheme(theme)); return true; }
  catch { return false; }
}
