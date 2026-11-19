import React from "react";
import { Mic } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function MicRequestsButton({
  count = 0,
  onClick,
  className = "",
  pauseGpuEffects = false,
}) {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative shrink-0 h-8 px-1.5 rounded-lg flex items-center justify-center gap-0.5 transition-all duration-300 ${
        pauseGpuEffects ? "" : "backdrop-blur-sm "
      }${
        count > 0
          ? pauseGpuEffects
            ? "bg-violet-600/85 text-white border border-fuchsia-300/60"
            : "bg-gradient-to-r from-violet-500/40 via-fuchsia-500/40 to-pink-500/40 hover:from-violet-400/50 hover:via-fuchsia-400/50 hover:to-pink-400/50 text-white shadow-[0_0_15px_rgba(217,70,239,0.4)] border border-transparent"
          : pauseGpuEffects
            ? "bg-white/90 text-slate-700 border border-slate-200 shadow-sm"
            : "bg-gradient-to-b from-white/40 to-slate-100/40 hover:from-white/50 hover:to-white/50 text-slate-700 border border-slate-200/50 shadow-sm"
      } ${className}`.trim()}
      title={t("s2.roomCore.micRequests")}
      aria-label={t("s2.roomCore.micRequests")}
    >
      <Mic
        className={`w-4 h-4 ${
          count > 0 ? (pauseGpuEffects ? "text-white" : "text-white animate-bounce") : "text-slate-700"
        }`}
      />
      <span className={`text-sm ${count > 0 && !pauseGpuEffects ? "animate-pulse" : ""}`} aria-hidden="true">
        🙋‍♂️
      </span>

      {count > 0 ? (
        <>
          <span
            className={`absolute -top-1.5 -end-1.5 min-w-[20px] h-[20px] px-1 rounded-full bg-gradient-to-tr from-red-500 to-orange-500 text-white text-[10px] font-bold flex items-center justify-center ring-1 ring-white z-10 ${
              pauseGpuEffects ? "" : "shadow-[0_0_10px_rgba(239,68,68,0.8)] animate-bounce"
            }`.trim()}
          >
            {count}
          </span>
          {!pauseGpuEffects ? (
            <span className="absolute inset-0 rounded-lg border-2 border-fuchsia-400/50 animate-ping opacity-75 pointer-events-none" />
          ) : null}
        </>
      ) : null}
    </button>
  );
}
