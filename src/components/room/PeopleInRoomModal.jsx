import ParticipantRosterRow from './ParticipantRosterRow';
import useSharedIdentities from '@/hooks/useParticipantIdentities';
import React from "react";
import { useTranslation } from "react-i18next";

export default function PeopleInRoomModal({
  isOpen,
  onClose,
  people = [],
  openUserCard,
  appearanceMap = {},
}) {
  const { t } = useTranslation();
  const identityFor = useSharedIdentities(
    isOpen ? people.map(person => person.identity || { id: person.user_id }) : []
  );
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50">
      <style>{`
        @keyframes modalEnter {
          from { opacity: 0; transform: scale(0.95) translateY(10px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
        .animate-modal-enter {
          animation: modalEnter 0.3s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(-15px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .stagger-item {
          opacity: 0;
          animation: slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        .gold-shine {
          position: relative;
          overflow: hidden;
        }
        .gold-shine::after {
          content: '';
          position: absolute;
          top: 0;
          left: -100%;
          width: 50%;
          height: 100%;
          background: linear-gradient(to right, rgba(255,255,255,0) 0%, rgba(255,255,255,0.8) 50%, rgba(255,255,255,0) 100%);
          transform: skewX(-20deg);
          animation: shine 3s infinite;
        }
        @keyframes shine {
          0% { left: -100%; }
          20% { left: 200%; }
          100% { left: 200%; }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-3px); }
        }
        .animate-float {
          animation: float 2.5s ease-in-out infinite;
        }
        @keyframes pulse-soft {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.05); }
        }
        .animate-pulse-soft {
          animation: pulse-soft 2s infinite;
        }
      `}</style>

      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity duration-300"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="absolute inset-0 flex items-end sm:items-center justify-center p-3 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-violet-100 overflow-hidden animate-modal-enter flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-violet-100 flex items-center justify-between bg-gradient-to-r from-violet-50 to-rose-50">
            <div className="font-bold text-slate-900 flex items-center gap-2">
              {t("s2.roomModals.peopleInRoom")}
              <span className="bg-slate-200 text-slate-700 text-xs px-2 py-0.5 rounded-full font-semibold">
                {people.length}
              </span>
            </div>

            <button
              className="min-h-[44px] min-w-[44px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-500 text-sm text-slate-500 hover:text-slate-900 hover:bg-slate-100 px-3 py-1.5 rounded-lg transition-all active:scale-95 font-medium"
              onClick={onClose}
            >
              {t("s2.roomModals.close")}
            </button>
          </div>

          <div className="max-h-[60vh] overflow-y-auto p-3 space-y-2.5 scroll-smooth">
            {people.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                <div className="text-4xl mb-3 opacity-50 animate-float">👻</div>
                <div className="text-sm font-medium">{t("s2.roomModals.noOneInRoom")}</div>
              </div>
            ) : (
              people.map((p, index) => (
                <ParticipantRosterRow
                  key={p.user_id || index}
                  person={p}
                  index={index}
                  openUserCard={openUserCard}
                  identityFor={identityFor}
                  appearance={p.user_id ? appearanceMap?.[String(p.user_id)] || null : null}
                />
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
