import React from 'react';
import { Radio, CalendarDays, TrendingUp, Trophy, Gamepad2 } from 'lucide-react';

const kinds = {
  breaking: { icon: Radio, title: ['Community moments', 'لحظات المجتمع'], copy: ['A space for verified community updates.', 'مساحة لأخبار حقيقية من مجتمع Famo.'] },
  events: { icon: CalendarDays, title: ['Live events', 'فعاليات مباشرة'], copy: ['Upcoming gatherings will appear here when announced.', 'التجمعات الجاية هتظهر هنا لما يتم الإعلان عنها.'] },
  trending: { icon: TrendingUp, title: ['Trending activities', 'أنشطة رائجة'], copy: ['Highlights will appear when activity is available.', 'أبرز الأنشطة هتظهر لما يكون فيه نشاط متاح.'] },
  championship: { icon: Trophy, title: ['Weekly championships', 'بطولات الأسبوع'], copy: ['Official competitions will appear when announced.', 'البطولات الرسمية هتظهر لما يتم الإعلان عنها.'] },
  games: { icon: Gamepad2, title: ['Games', 'ألعاب'], copy: ['A space for available games, when connected.', 'مساحة للألعاب المتاحة بعد ربطها.'] },
};

// Explicit preparation surface only. Never mounted in the live Home feed without data.
export default function HomeMomentPlaceholder({ kind = 'breaking', arabic = false }) {
  const item = kinds[kind];
  if (!item) return null;
  const Icon = item.icon, language = arabic ? 1 : 0;
  return <section className={`home-moment-placeholder home-moment-placeholder--${kind}`} dir={arabic ? 'rtl' : 'ltr'}>
    <Icon size={24} aria-hidden="true" />
    <div><small>{arabic ? 'مساحة مستقبلية' : 'Future space'}</small>
      <h2>{item.title[language]}</h2><p>{item.copy[language]}</p></div>
  </section>;
}
