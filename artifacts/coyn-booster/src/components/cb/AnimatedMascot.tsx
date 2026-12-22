import { useEffect, useState } from "react";

type MascotVariant = "home" | "signup" | "signup-success" | "signin" | "workspace";

const COINS = [
  { id: 1, left: "14%", delay: "0s", duration: "2.8s", rollDir: -1, size: 22 },
  { id: 2, left: "78%", delay: "0.55s", duration: "3.1s", rollDir: 1, size: 24 },
  { id: 3, left: "22%", delay: "1.15s", duration: "2.6s", rollDir: -1, size: 19 },
  { id: 4, left: "72%", delay: "1.7s", duration: "2.9s", rollDir: 1, size: 21 },
  { id: 5, left: "18%", delay: "2.25s", duration: "3.2s", rollDir: -1, size: 20 },
  { id: 6, left: "82%", delay: "2.75s", duration: "2.7s", rollDir: 1, size: 23 },
];

export function AnimatedMascot({
  variant = "home",
  className = "",
}: {
  variant?: MascotVariant;
  className?: string;
}) {
  const [firstVisit, setFirstVisit] = useState(false);

  useEffect(() => {
    if (variant !== "home") return;
    try {
      const key = "cb_home_first_visit_v1";
      if (!localStorage.getItem(key)) {
        setFirstVisit(true);
        localStorage.setItem(key, "1");
      }
    } catch {
      // Ignore storage errors in restricted iframes.
    }
  }, [variant]);

  const bubble =
    variant === "signup-success"
      ? { text: "Welcome aboard!", badge: "👍" }
      : variant === "signup"
        ? { text: "Hello, welcome!", badge: "👋" }
        : variant === "signin"
          ? { text: "Welcome back!", badge: "🔥" }
          : variant === "home" && firstVisit
            ? { text: "Great choice coming here!", badge: "👏" }
            : null;

  const isCompact = variant === "workspace";
  const isAuth = variant === "signup" || variant === "signup-success" || variant === "signin";
  const mascotSize = isCompact
    ? "h-24 w-24"
    : isAuth
      ? "h-28 w-28 sm:h-32 sm:w-32"
      : "h-48 w-48 sm:h-56 sm:w-56";

  const animClass =
    variant === "signup-success"
      ? "cb-mascot-thumbsup"
      : variant === "signup"
        ? "cb-mascot-wave"
        : variant === "home" && firstVisit
          ? "cb-mascot-clap"
          : "cb-mascot-power";

  const showCoins = variant === "home" || variant === "signup" || variant === "signup-success";

  return (
    <div className={`relative inline-flex flex-col items-center select-none ${className}`}>
      <style>{`
        @keyframes cbMascotPower {
          0%, 100% { transform: translateY(0) scale(1) rotate(0deg); filter: drop-shadow(0 16px 32px rgba(239,68,68,0.45)); }
          30% { transform: translateY(-9px) scale(1.045) rotate(-2deg); filter: drop-shadow(0 22px 42px rgba(239,68,68,0.72)); }
          65% { transform: translateY(-4px) scale(1.02) rotate(2deg); filter: drop-shadow(0 18px 36px rgba(239,68,68,0.58)); }
        }
        @keyframes cbMascotWave {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          20% { transform: translateY(-7px) rotate(-6deg); }
          40% { transform: translateY(-5px) rotate(6deg); }
          60% { transform: translateY(-7px) rotate(-5deg); }
          80% { transform: translateY(-3px) rotate(4deg); }
        }
        @keyframes cbMascotClap {
          0%, 100% { transform: translateY(0) scale(1); }
          15%, 45%, 75% { transform: translateY(-10px) scale(1.07, 0.96); }
          30%, 60% { transform: translateY(0) scale(0.96, 1.05); }
        }
        @keyframes cbMascotThumbsUp {
          0% { transform: scale(0.92) translateY(4px); }
          40% { transform: scale(1.1) translateY(-12px) rotate(-3deg); }
          70% { transform: scale(1.03) translateY(-6px) rotate(2deg); }
          100% { transform: scale(1) translateY(0) rotate(0deg); }
        }
        @keyframes cbCoinDropLeft {
          0% { transform: translate(0, 0) scale(0.6) rotate(0deg); opacity: 0; }
          12% { opacity: 1; }
          58% { transform: translate(-18px, 84px) scale(1) rotate(-240deg); opacity: 1; }
          72% { transform: translate(-34px, 74px) scale(0.96) rotate(-340deg); opacity: 0.95; }
          100% { transform: translate(-72px, 92px) scale(0.82) rotate(-580deg); opacity: 0; }
        }
        @keyframes cbCoinDropRight {
          0% { transform: translate(0, 0) scale(0.6) rotate(0deg); opacity: 0; }
          12% { opacity: 1; }
          58% { transform: translate(18px, 84px) scale(1) rotate(240deg); opacity: 1; }
          72% { transform: translate(34px, 74px) scale(0.96) rotate(340deg); opacity: 0.95; }
          100% { transform: translate(72px, 92px) scale(0.82) rotate(580deg); opacity: 0; }
        }
        @keyframes cbAuraPulse {
          0%, 100% { transform: scale(0.94); opacity: 0.35; }
          50% { transform: scale(1.14); opacity: 0.72; }
        }
        @keyframes cbBubbleFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
        .cb-mascot-power { animation: cbMascotPower 2.6s ease-in-out infinite; }
        .cb-mascot-wave { animation: cbMascotWave 2.2s ease-in-out infinite; }
        .cb-mascot-clap { animation: cbMascotClap 1.9s ease-in-out infinite; }
        .cb-mascot-thumbsup { animation: cbMascotThumbsUp 1.1s ease-out 2, cbMascotPower 2.6s ease-in-out 2.2s infinite; }
        .cb-aura-pulse { animation: cbAuraPulse 2.4s ease-in-out infinite; }
        .cb-bubble-float { animation: cbBubbleFloat 2.2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .cb-mascot-power, .cb-mascot-wave, .cb-mascot-clap, .cb-mascot-thumbsup, .cb-aura-pulse, .cb-bubble-float {
            animation: none !important;
          }
        }
      `}</style>

      {bubble && (
        <div className="cb-bubble-float relative z-20 mb-2 inline-flex items-center gap-1.5 rounded-full border border-red-500/45 bg-[#160b0e]/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-[0_8px_24px_-6px_rgba(239,68,68,0.7)]">
          <span>{bubble.text}</span>
          <span aria-hidden="true" className="text-sm">{bubble.badge}</span>
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-b border-r border-red-500/45 bg-[#160b0e]"
          />
        </div>
      )}

      <div className="relative flex items-center justify-center">
        {/* King-of-Fighters style crimson power aura */}
        <div
          aria-hidden="true"
          className="cb-aura-pulse pointer-events-none absolute inset-2 rounded-full bg-radial from-red-500/45 via-red-600/15 to-transparent blur-2xl"
        />

        {/* Unlimited falling & rolling red coins */}
        {showCoins && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-visible">
            {COINS.map((coin) => (
              <img
                key={coin.id}
                src={`${import.meta.env.BASE_URL}coyn-booster-face-coin.png`}
                alt=""
                width={coin.size}
                height={coin.size}
                style={{
                  position: "absolute",
                  left: coin.left,
                  top: "44%",
                  width: coin.size,
                  height: coin.size,
                  animationName: coin.rollDir < 0 ? "cbCoinDropLeft" : "cbCoinDropRight",
                  animationDuration: coin.duration,
                  animationDelay: coin.delay,
                  animationTimingFunction: "cubic-bezier(0.22, 0.61, 0.36, 1)",
                  animationIterationCount: "infinite",
                }}
                className="object-contain drop-shadow-[0_4px_10px_rgba(239,68,68,0.75)]"
              />
            ))}
          </div>
        )}

        <img
          src={`${import.meta.env.BASE_URL}coyn-booster-mascot.png`}
          alt="Coyn Booster Mascot"
          className={`relative z-10 object-contain ${mascotSize} ${animClass}`}
        />
      </div>
    </div>
  );
}
