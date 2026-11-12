// Plain caption storage; no new columns or notification side effects.
export function addHashtags(caption, input) {
 const tags=input.trim().split(/[\s,،]+/u).filter(Boolean).map(x=>x.replace(/^#/u,''));
 if(!tags.length || tags.some(x=>!/^([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]{0,49})$/u.test(x)))throw Error('Use letters, numbers or underscores for each hashtag (up to 50 characters).');
 const existing=new Set([...caption.matchAll(/(?:^|\s)#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*)/gu)].map(x=>x[1].toLowerCase()));
 const added=tags.filter(t=>{const key=t.toLowerCase();if(existing.has(key))return false;existing.add(key);return true;});
 const result=caption+(added.length?(caption && !/\s$/.test(caption)?' ':'')+added.map(x=>'#'+x).join(' '):'');
 if(result.length>500)throw Error('Keep the caption and hashtags within 500 characters.');
 return result;
}
export function mentionToken(person){
 const id=String(person.profile_id||'');if(!/^[1-9][0-9]{0,17}$/.test(id))throw Error('This friend is unavailable.');
 const name=String(person.name||'Friend').replace(/[\r\n@()#]/g,' ').replace(/\s+/g,' ').trim().slice(0,60)||'Friend';
 return '@'+name+' (#'+id+')';
}
export function repostCaption(caption,people){
 if(!people.length)return caption;
 if(people.length>5)throw Error('Choose up to 5 friends.');
 const unique=[...new Map(people.map(p=>[String(p.profile_id),p])).values()];
 const result=unique.map(mentionToken).join(' ')+(caption?'\n\n'+caption:'');
 if(result.length>500)throw Error('There is not enough caption space for these mentions. Remove a friend or repost without mentions.');
 return result;
}
export function captionParts(text=''){
 const pattern=/@([^@\r\n()]{1,60}) \(#([1-9][0-9]{0,17})\)|(^|[\s])#([\p{L}\p{N}_][\p{L}\p{M}\p{N}_]{0,49})(?![\p{L}\p{M}\p{N}_])/gu;
 const parts=[];let end=0;
 for(const m of String(text).matchAll(pattern)){if(m.index>end)parts.push({text:text.slice(end,m.index)});if(m[2])parts.push({text:'@'+m[1],profileId:m[2]});else{if(m[3])parts.push({text:m[3]});parts.push({text:'#'+m[4],tag:true});}end=m.index+m[0].length;}
 if(end<text.length)parts.push({text:text.slice(end)});return parts;
}
