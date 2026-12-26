import { useEffect, useId, useRef, useState } from "react";
import { Eye, Info, X } from "lucide-react";

type AdminHelpTipProps = {
  title: string;
  whatItDoes: string;
  whatItControls: string;
  whenChanged: string;
  icon?: "info" | "eye";
};

/**
 * Clickable plain-language help popover for Administrator sections and settings.
 * Works on both desktop and touchscreens (no hover-only dependency).
 */
export function AdminHelpTip({
  title,
  whatItDoes,
  whatItControls,
  whenChanged,
  icon = "info",
}: AdminHelpTipProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function handleOutside(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOpen(false);
        return;
      }
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleOutside);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleOutside);
    };
  }, [open]);

  const IconComponent = icon === "eye" ? Eye : Info;

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={`Explain ${title}`}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
          open
            ? "border-red-500/70 bg-red-600/25 text-red-200"
            : "border-white/15 bg-white/[0.04] text-zinc-400 hover:border-red-500/50 hover:text-white"
        }`}
        title={`What is ${title}?`}
      >
        <IconComponent className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={`${title} help`}
          className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-red-500/40 bg-[#0d0d12] p-3.5 text-left text-xs shadow-[0_20px_50px_rgba(0,0,0,0.9)] sm:w-80"
        >
          <div className="flex items-start justify-between gap-2 border-b border-white/10 pb-2">
            <strong className="text-xs font-bold text-white">{title}</strong>
            <button
              type="button"
              aria-label={`Close ${title} help`}
              onClick={() => setOpen(false)}
              className="rounded p-0.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <dl className="mt-2.5 space-y-2 text-[11px] leading-relaxed">
            <div>
              <dt className="font-bold uppercase tracking-wider text-red-300">What it does</dt>
              <dd className="mt-0.5 text-zinc-300">{whatItDoes}</dd>
            </div>
            <div>
              <dt className="font-bold uppercase tracking-wider text-emerald-300">What it controls</dt>
              <dd className="mt-0.5 text-zinc-300">{whatItControls}</dd>
            </div>
            <div>
              <dt className="font-bold uppercase tracking-wider text-zinc-400">When changed</dt>
              <dd className="mt-0.5 text-zinc-300">{whenChanged}</dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
