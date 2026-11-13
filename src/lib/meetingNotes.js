import i18n from '@/i18n';

export function noteLinks(text) {
  const pieces=[];let offset=0;
  for(const match of text.matchAll(/\b(?:https?:\/\/|www\.)[^\s<>"']+/gi)) {
    const value=match[0].replace(/[.,!?;:]+$/,'').replace(/\)+$/, tail => {
      const balance=(match[0].match(/\(/g)||[]).length-(match[0].match(/\)/g)||[]).length;
      return balance<0?tail.slice(0,Math.max(0,tail.length+balance)):tail;
    });
    let url;try{url=new URL(value.startsWith('www.')?'https://'+value:value);}catch{continue;}
    if(!['http:','https:'].includes(url.protocol)||!url.hostname)continue;
    if(match.index>offset)pieces.push({text:text.slice(offset,match.index)});
    pieces.push({text:value,href:url.href});offset=match.index+value.length;
  }
  if(offset<text.length)pieces.push({text:text.slice(offset)});
  return pieces;
}

export function meetingDuration(seconds) {
  const totalMinutes = Math.floor(Math.max(0, Number(seconds) || 0) / 60);
  const hours = Math.floor(totalMinutes / 60);
  if (hours) {
    return i18n.t('s4.familyMeet.duration.hoursMinutes', { hours, minutes: totalMinutes % 60 });
  }
  if (totalMinutes) {
    return i18n.t('s4.familyMeet.duration.minutes', { minutes: totalMinutes });
  }
  return i18n.t('s4.familyMeet.duration.underMinute');
}
