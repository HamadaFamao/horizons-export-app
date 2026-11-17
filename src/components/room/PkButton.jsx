import React from "react";
import { useTranslation } from "react-i18next";
import { Swords } from "lucide-react";

export default function PkButton({
  onClick,
  disabled = false,
  className = "",
}) {
  const { t } = useTranslation();
  const label = t("s2.liveRoom.pkLabel");
  const title = t("s2.roomModals.startPk");

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`shrink-0 inline-flex items-center justify-center gap-1 h-9 sm:h-10 px-2 sm:px-2.5 rounded-xl text-xs font-extrabold transition shadow-sm ${
        disabled
          ? "bg-purple-300 text-white cursor-not-allowed opacity-70"
          : "bg-gradient-to-r from-fuchsia-600 to-purple-600 hover:from-fuchsia-500 hover:to-purple-500 text-white hover:shadow-[0_0_12px_rgba(168,85,247,0.45)] active:scale-95"
      } ${className}`.trim()}
      title={title}
      aria-label={title}
    >
      <Swords className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
