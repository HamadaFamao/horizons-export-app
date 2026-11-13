import React from 'react';
import {Link} from 'react-router-dom';
import {useTranslation} from 'react-i18next';
import './live-ended.css';

export default function LiveEndedScreen({host,broadcast,duration,cleanupPending,hasAlternative,switching,onNext,handlers={}}){
 const {t}=useTranslation();
 const reasonKey=['host_ended','host_timeout','away_timeout'].includes(broadcast.end_reason)?'reason_'+broadcast.end_reason:'reason_default';
 const explanation=t('s3.endedScreen.'+reasonKey);
 return <main {...handlers} className="live-ended-screen" aria-labelledby="live-ended-title"><section className="live-ended-card">
 <h1 id="live-ended-title">{t('s3.endedScreen.title')}</h1><p>{explanation}</p>
 {host&&<dl><div><dt>{t('s3.endedScreen.duration')}</dt><dd>{t('s3.endedScreen.duration_value',{minutes:Math.floor(duration/60),seconds:duration%60})}</dd></div><div><dt>{t('s3.endedScreen.peak_viewers')}</dt><dd>{broadcast.peak_viewers}</dd></div><div><dt>{t('s3.endedScreen.unique_viewers')}</dt><dd>{broadcast.unique_viewers}</dd></div></dl>}
 {cleanupPending&&<p role="status">{t('s3.endedScreen.cleanup_pending')}</p>}
 {hasAlternative&&<button disabled={switching} onClick={onNext}>{switching?t('s3.endedScreen.opening_another'):t('s3.endedScreen.watch_another')}</button>}
 <Link to="/live">{t('s3.endedScreen.back_to_discovery')}</Link></section></main>;
}
