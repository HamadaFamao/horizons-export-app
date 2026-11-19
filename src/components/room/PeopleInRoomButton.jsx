import React from "react";
import { useTranslation } from "react-i18next";

export default function PeopleInRoomButton({
  people = [],
  onClick,
  pauseGpuEffects = false,
}) {
  const { t } = useTranslation();
  const topPeople = Array.isArray(people) ? people.slice(0, 3) : [];
  const totalCount = Array.isArray(people) ? people.length : 0;

  return (
    <button
      onClick={onClick}
      className={`shrink-0 flex items-center gap-1 sm:gap-2 rounded-full ${
        pauseGpuEffects ? "bg-slate-900/90" : "bg-black/70 backdrop-blur"
      } px-1.5 sm:px-2 py-1 sm:py-1.5 shadow-md hover:bg-black/80 transition`}
      title={t("s2.roomCore.peopleInRoom")}
      aria-label={t("s2.roomCore.peopleInRoom")}
      type="button"
    >
      <div className="flex items-center -space-x-2.5 sm:-space-x-2">
        {topPeople.length > 0 ? (
          topPeople.map((user, index) => (
            <div
              key={user.user_id || index}
              className={`relative ${
                index === 0 ? "z-30" : index === 1 ? "z-20" : "z-10"
              }`}
            >
              <div className="h-6 w-6 sm:h-8 sm:w-8 rounded-full ring-2 ring-black overflow-hidden bg-slate-200">
                <img
                  src={user.avatar || "/default-avatar.png"}
                  alt={user.name || t("s2.roomCore.defaultUser")}
                  className="h-full w-full object-cover"
                />
              </div>

              {index === 0 ? (
                <span
                  className={`absolute -top-1.5 -right-1 sm:-right-1.5 z-40 text-[11px] sm:text-[14px] ${
                    pauseGpuEffects ? "" : "animate-bounce scale-110 drop-shadow"
                  }`.trim()}
                >
                  👑
                </span>
              ) : null}
            </div>
          ))
        ) : (
          <div className="flex items-center justify-center h-6 w-6 sm:h-8 sm:w-8 rounded-full bg-white/15 text-white text-[11px] sm:text-xs">
            0
          </div>
        )}
      </div>

      <div className="min-w-[12px] sm:min-w-[18px] text-white text-xs sm:text-sm font-semibold leading-none text-center">
        {totalCount}
      </div>
    </button>
  );
}
