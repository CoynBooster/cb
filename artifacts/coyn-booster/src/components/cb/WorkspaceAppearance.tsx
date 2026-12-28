import { useEffect, useState } from "react";
import { Check, Palette } from "lucide-react";
import { normalizeWorkspaceTheme, readWorkspaceTheme, saveWorkspaceTheme, WORKSPACE_THEME_KEY, type WorkspaceTheme } from "../../lib/workspace-theme";

const EVENT = "cb-workspace-theme-change";
export function useWorkspaceAppearance() {
  const [theme, setTheme] = useState<WorkspaceTheme>("blue");
  const [saved, setSaved] = useState(true);
  useEffect(() => {
    const load = () => {
      try { setTheme(readWorkspaceTheme(window.localStorage)); } catch { setTheme("blue"); }
    };
    const local = (event: Event) => setTheme(normalizeWorkspaceTheme((event as CustomEvent).detail));
    const remote = (event: StorageEvent) => { if (event.key === WORKSPACE_THEME_KEY || event.key === null) load(); };
    load();
    window.addEventListener(EVENT, local);
    window.addEventListener("storage", remote);
    return () => { window.removeEventListener(EVENT, local); window.removeEventListener("storage", remote); };
  }, []);
  function choose(next: WorkspaceTheme) {
    const blue = normalizeWorkspaceTheme(next);
    setTheme(blue);
    try { setSaved(saveWorkspaceTheme(window.localStorage, blue)); } catch { setSaved(false); }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: blue }));
  }
  return { theme, choose, saved, className: "cw-shell cw-theme-blue cw-clean-workspace" };
}

export function WorkspaceAppearance({ theme, choose, saved }: Pick<ReturnType<typeof useWorkspaceAppearance>, "theme" | "choose" | "saved">) {
  void choose;
  return <details className="cw-appearance">
    <summary aria-label="Brand colour theme"><Palette size={18} /><span className="cw-theme-label">Theme</span></summary>
    <div className="cw-appearance-popover">
      <strong>Coyn Booster Blue</strong>
      <p>Strong blue brand theme is standard across header, login, dashboard and logo surfaces.</p>
      <div role="group" aria-label="Workspace colour theme">
        <button type="button" aria-pressed={theme === "blue"} onClick={() => {}}>
          <span className="cw-theme-swatch cw-theme-swatch-blue" aria-hidden="true" />
          <span><strong>Ocean Blue</strong><small>Brand standard · active</small></span>
          {theme === "blue" && <Check size={17} aria-hidden="true" />}
        </button>
      </div>
      {!saved && <p role="status">Applied for this visit. Browser storage is unavailable.</p>}
    </div>
  </details>;
}
