import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

export default function RoomCoverReminder({ room, userId, onChoose }) {
  const [dismissed, setDismissed] = useState(null);
  const { t, i18n } = useTranslation();

  if (!room || room.owner_user_id !== userId || room.avatar_url?.trim() || dismissed === room.id) {
    return null;
  }

  return (
    <aside
      dir={i18n.dir()}
      className="absolute top-20 inset-x-3 z-[85] mx-auto max-w-md rounded-2xl border border-amber-200 bg-white p-4 shadow-lg"
      aria-label={t('s2.roomsLobby.coverReminderAria')}
    >
      <p className="font-semibold text-slate-900">{t('s2.roomsLobby.coverReminderTitle')}</p>
      <p className="mt-1 text-sm text-slate-600">{t('s2.roomsLobby.coverReminderBody')}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="min-h-11 rounded-xl bg-rose-600 px-4 text-white"
          onClick={onChoose}
        >
          {t('s2.roomsLobby.chooseCoverBtn')}
        </button>
        <button
          type="button"
          className="min-h-11 px-4 text-slate-600"
          onClick={() => setDismissed(room.id)}
        >
          {t('s2.roomsLobby.laterBtn')}
        </button>
      </div>
    </aside>
  );
}
