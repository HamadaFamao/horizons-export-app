import React from 'react';
import {Link} from 'react-router-dom';
import {internalSharePath} from '@/lib/contentShare';
export default function SharedMessageText({text}) {
 return String(text||'').split(/(https?:\/\/[^\s]+)/g).map((part,index)=>{const path=internalSharePath(part,window.location.origin);return path?<Link key={index} className="underline font-semibold break-all" to={path}>{part}</Link>:part;});
}
