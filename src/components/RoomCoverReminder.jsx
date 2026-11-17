import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function RoomCoverReminder({ room, userId, onChoose }) {
  const [dismissedRoomId, setDismissedRoomId] = useState(null);
  const { t, i18n } = useTranslation();

  if (
    !room ||
    String(room.owner_user_id) !== String(userId) ||
    room.avatar_url?.trim() ||
    dismissedRoomId === room.id
  ) {
    return null;
  }

  return (
    <aside
      dir={i18n.dir()}
      className="absolute top-28 sm:top-24 inset-x-3 z-40 mx-auto max-w-md rounded-2xl border border-amber-200 bg-white/95 backdrop-blur-md p-4 shadow-lg"
      aria-label={t('s2.roomsLobby.coverReminderAria')}
    >
      <p className="font-semibold text-slate-900 text-start">
        {t('s2.roomsLobby.coverReminderTitle')}
      </p>
      <p className="mt-1 text-sm text-slate-600 text-start">
        {t('s2.roomsLobby.coverReminderBody')}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          className="min-h-10 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 text-sm font-semibold text-white transition"
          onClick={onChoose}
        >
          {t('s2.roomsLobby.chooseCoverBtn')}
        </button>
        <button
          type="button"
          className="min-h-10 px-4 text-sm font-medium text-slate-600 hover:text-slate-900 transition"
          onClick={() => setDismissedRoomId(room.id)}
        >
          {t('s2.roomsLobby.laterBtn')}
        </button>
      </div>
    </aside>
  );
}
