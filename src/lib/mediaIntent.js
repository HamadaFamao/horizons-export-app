import {videoMutedPreference} from './videoSoundPreference';
let paused = false;
export const manualMediaPause = () => paused;
export function setManualMediaPause(value) { paused = Boolean(value); }
export function viewerPlayback(saved) { return {time:0,muted:false,volume:1,rate:1,...saved,paused:paused,muted:videoMutedPreference(saved?.muted ?? false)}; }
