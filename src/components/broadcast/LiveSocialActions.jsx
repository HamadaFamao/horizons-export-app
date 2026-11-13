import React from 'react';
import {useTranslation} from 'react-i18next';
import {Globe,Music,UserPlus,Share2,MoreHorizontal} from 'lucide-react';
export default function LiveSocialActions({onGlobalMessage,globalDisabled,onMusic,musicPlaying=false,onGuests,pendingGuests=0,onShare,onMore}){
 const {t}=useTranslation();
 return <nav className="live-social-actions" aria-label={t('s3.socialActions.actionsAria')}>
 {onGlobalMessage&&<button type="button" aria-label={t('s3.socialActions.globalAria')} disabled={globalDisabled} onClick={onGlobalMessage}><Globe size={18}/><span className="live-global-label"><span className="live-global-label-full">{t('s3.socialActions.globalMessage')}</span><span className="live-global-label-compact" aria-hidden="true">{t('s3.socialActions.globalShort')}</span></span></button>}
 {onMusic&&<button type="button" aria-label={t('s3.socialActions.musicAria')} aria-pressed={!!musicPlaying} onClick={onMusic}><Music size={18}/><span>{t('s3.socialActions.music')}</span></button>}
 {onGuests&&<button type="button" onClick={onGuests}><UserPlus size={18}/><span>{t('s3.socialActions.guests')}</span>{pendingGuests>0&&<b>{pendingGuests}</b>}</button>}
 {onShare&&<button type="button" onClick={onShare}><Share2 size={18}/><span>{t('s3.socialActions.share')}</span></button>}
 {onMore&&<button type="button" aria-label={t('s3.socialActions.moreAria')} onClick={onMore}><MoreHorizontal size={21}/><span>{t('s3.socialActions.more')}</span></button>}
 </nav>;
}
