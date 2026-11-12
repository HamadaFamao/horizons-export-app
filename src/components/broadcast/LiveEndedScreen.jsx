import React from 'react';
import {Link} from 'react-router-dom';
import './live-ended.css';
export default function LiveEndedScreen({host,broadcast,duration,cleanupPending,hasAlternative,switching,onNext,handlers={}}){
 const explanation=({host_ended:'The host ended this Live.',host_timeout:'The host connection did not recover.',away_timeout:'The Away period ended.'})[broadcast.end_reason]||'This Live has ended.';
 return <main {...handlers} className="live-ended-screen" aria-labelledby="live-ended-title"><section className="live-ended-card">
 <h1 id="live-ended-title">Live ended</h1><p>{explanation}</p>
 {host&&<dl><div><dt>Duration</dt><dd>{Math.floor(duration/60)}m {duration%60}s</dd></div><div><dt>Peak viewers</dt><dd>{broadcast.peak_viewers}</dd></div><div><dt>Unique viewers</dt><dd>{broadcast.unique_viewers}</dd></div></dl>}
 {cleanupPending&&<p role="status">Finishing media cleanup…</p>}
 {hasAlternative&&<button disabled={switching} onClick={onNext}>{switching?'Opening another Live…':'Watch another Live'}</button>}
 <Link to="/live">Back to Live discovery</Link></section></main>;
}
