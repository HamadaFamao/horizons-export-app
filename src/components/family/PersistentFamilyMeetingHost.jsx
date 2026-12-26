import React, { lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Maximize2, Radio, X } from 'lucide-react';
import { useFamilyMeetingSession } from '@/contexts/FamilyMeetingContext';
import { FAMILY_MEETING_PATH } from '@/lib/familyMeeting';

const FamilyMeetingRoom = lazy(() => import('@/components/family/FamilyMeetingRoom'));

export default function PersistentFamilyMeetingHost() {
  const ctx = useFamilyMeetingSession();
  const location = useLocation();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isAr = String(i18n.resolvedLanguage || i18n.language || '').toLowerCase().startsWith('ar');

  if (!ctx?.session?.family) return null;

  const isOnMeetingRoute =
    location.pathname === '/profile' &&
    new URLSearchParams(location.search).get('space') === 'family-meeting';

  const isMinimized = ctx.minimized || !isOnMeetingRoute;

  const handleRestore = () => {
    ctx.restoreMeeting();
    if (!isOnMeetingRoute) {
      navigate(FAMILY_MEETING_PATH);
    }
  };

  return (
    <>
      <div
        aria-hidden={isMinimized ? 'true' : undefined}
        className={isMinimized ? 'hidden pointer-events-none' : 'fixed inset-0 z-[70] bg-slate-950'}
        data-persistent-family-meeting="true"
        data-minimized={isMinimized ? 'true' : 'false'}
      >
        <Suspense fallback={null}>
          <FamilyMeetingRoom
            family={ctx.session.family}
            isMinimized={isMinimized}
            onMinimize={() => {
              ctx.minimizeMeeting();
              if (isOnMeetingRoute) {
                navigate('/profile?space=family-studio');
              }
            }}
            onExitMeeting={() => {
              if (isOnMeetingRoute) {
                navigate('/profile?space=family-studio', { replace: true });
              }
              ctx.closeMeeting();
            }}
            onMeetingEnded={() => {
              ctx.closeMeeting();
            }}
            onMetaChange={ctx.updateMeetingMeta}
          />
        </Suspense>
      </div>

      {isMinimized && (
        <div
          dir={i18n.dir()}
          className="fixed bottom-20 end-3 sm:bottom-5 sm:end-5 z-[75] flex items-center gap-2.5 rounded-2xl border border-emerald-400/60 bg-slate-900/95 px-3.5 py-2.5 text-white shadow-xl backdrop-blur"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
          </span>
          <button
            type="button"
            onClick={handleRestore}
            className="flex items-center gap-2 text-start min-w-0 max-w-[180px]"
          >
            <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate">
                {ctx.session.title || (isAr ? 'اجتماع العائلة' : 'Family Meeting')}
              </div>
              <div className="text-[10px] text-emerald-300">
                {isAr ? 'اضغط للعودة للقاء' : 'Tap to return'}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={handleRestore}
            className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
            title={isAr ? 'العودة للقاء' : 'Return to meeting'}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={ctx.closeMeeting}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-600 text-white shrink-0"
            title={isAr ? 'مغادرة اللقاء' : 'Leave meeting'}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
