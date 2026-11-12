import React from 'react';
import {Globe,UserPlus,Share2,MoreHorizontal} from 'lucide-react';
export default function LiveSocialActions({onGlobalMessage,globalDisabled,onGuests,pendingGuests=0,onShare,onMore}){
 return <nav className="live-social-actions" aria-label="Live actions">
 {onGlobalMessage&&<button type="button" aria-label="Global message · 100 Coins" disabled={globalDisabled} onClick={onGlobalMessage}><Globe size={18}/><span className="live-global-label"><span className="live-global-label-full">Global Message</span><span className="live-global-label-compact" aria-hidden="true">Global</span></span></button>}
 {onGuests&&<button type="button" onClick={onGuests}><UserPlus size={18}/><span>Guests</span>{pendingGuests>0&&<b>{pendingGuests}</b>}</button>}
 {onShare&&<button type="button" onClick={onShare}><Share2 size={18}/><span>Share</span></button>}
 {onMore&&<button type="button" aria-label="More Live actions" onClick={onMore}><MoreHorizontal size={21}/><span>More</span></button>}
 </nav>;
}
