import { useEffect, useState } from "react";
import { Palette, Check } from "lucide-react";
import { normalizeWorkspaceTheme, readWorkspaceTheme, saveWorkspaceTheme, WORKSPACE_THEME_KEY, type WorkspaceTheme } from "../../lib/workspace-theme";

const EVENT = "cb-workspace-theme-change";
export function useWorkspaceAppearance() {
  // Stable blue SSR default matching the updated Coyn Booster identity; browser preference loads after hydration.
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
    setTheme(next);
    try { setSaved(saveWorkspaceTheme(window.localStorage, next)); } catch { setSaved(false); }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
  }
  return { theme, choose, saved, className: `cw-shell cw-theme-${theme === "brand" ? "red" : "blue"} cw-clean-workspace` };
}

export function WorkspaceAppearance({ theme, choose, saved }: Pick<ReturnType<typeof useWorkspaceAppearance>, "theme" | "choose" | "saved">) {
  return <details className="cw-appearance">
    <summary aria-label="Change colour theme"><Palette size={18} /><span className="cw-theme-label">Theme</span></summary>
    <div className="cw-appearance-popover">
      <strong>Colour theme</strong>
      <p>Your preference on this browser. Trading settings stay unchanged.</p>
      <div role="group" aria-label="Workspace colour theme">
        {([['blue', 'Ocean Blue', 'Blue & midnight (default)'], ['brand', 'Crimson Classic', 'Crimson & charcoal']] as const).map(([value, label, description]) =>
          <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
            <span className={`cw-theme-swatch cw-theme-swatch-${value}`} aria-hidden="true" />
            <span><strong>{label}</strong><small>{description}</small></span>
            {theme === value && <Check size={17} aria-hidden="true" />}
          </button>)}
      </div>
      {!saved && <p role="status">Applied for this visit. Browser storage is unavailable.</p>}
    </div>
  </details>;
}
