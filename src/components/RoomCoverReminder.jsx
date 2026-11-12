import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
export default function RoomCoverReminder({ room, userId, onChoose }) {
  const [dismissed, setDismissed] = useState(null);
  const { i18n } = useTranslation();
  const ar = i18n.language.startsWith('ar');
  if (!room || room.owner_user_id !== userId || room.avatar_url?.trim() || dismissed === room.id) return null;
  return <aside dir={ar ? 'rtl' : 'ltr'} className="absolute top-20 inset-x-3 z-[85] mx-auto max-w-md rounded-2xl border border-amber-200 bg-white p-4 shadow-lg" aria-label={ar ? 'صورة الغرفة' : 'Room cover reminder'}><p className="font-semibold text-slate-900">{ar ? 'خلّي غرفتك معروفة بصورتها' : 'Give your room a recognizable cover'}</p><p className="mt-1 text-sm text-slate-600">{ar ? 'الصورة بتساعد الناس يعرفوا غرفتك ويدخلوها. غرفتك شغّالة عادي.' : 'A cover helps people recognize and join your room. Your existing room stays available.'}</p><div className="mt-3 flex gap-2"><button className="min-h-11 rounded-xl bg-rose-600 px-4 text-white" onClick={onChoose}>{ar ? 'اختار Cover' : 'Choose cover'}</button><button className="min-h-11 px-4 text-slate-600" onClick={() => setDismissed(room.id)}>{ar ? 'لاحقًا' : 'Later'}</button></div></aside>;
}
