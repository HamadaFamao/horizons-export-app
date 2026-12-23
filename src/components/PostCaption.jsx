import {hashtagHref} from '@/lib/hashtags';
import React from 'react';
import {Link} from 'react-router-dom';
import {captionParts} from '@/lib/postText';
export default function PostCaption({text}){return <span dir="auto" translate="no" className="notranslate" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{captionParts(text).map((p,i)=>p.profileId?<Link key={i} to={'/user/'+p.profileId} className="font-semibold underline" aria-label={p.text+' (Famo ID '+p.profileId+')'}>{p.text}</Link>:p.tag?<Link key={i} to={hashtagHref(p.text)} onClick={e=>e.stopPropagation()} className="font-semibold underline" aria-label={"Explore "+p.text}>{p.text}</Link>:<React.Fragment key={i}>{p.text}</React.Fragment>)}</span>;}
