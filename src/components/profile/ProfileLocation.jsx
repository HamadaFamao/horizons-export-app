import React from 'react';
import { MapPin } from 'lucide-react';
import CountryDisplay from '@/components/CountryDisplay';
import { profileLocations } from '@/lib/profileLocation';
export default function ProfileLocation({ profile }) {
  const { living, origin, location } = profileLocations(profile);
  if (!living && !origin && !location) return null;
  return <div aria-label="Profile location" className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
    {living && <CountryDisplay code={living} prefix="Lives in" />}
    {origin && <CountryDisplay code={origin} prefix="From" />}
    {location && <span className="inline-flex min-w-0 items-center gap-1 text-sm text-gray-600"><MapPin aria-hidden="true" size={14} className="shrink-0"/><span className="break-words">{location}</span></span>}
  </div>;
}
