// Conservative decimal MB: never exceeds a dashboard limit of 50 MB.
export const VIDEO_MAX_BYTES=50_000_000;
export const RECORDING_STOP_BYTES=48_000_000;
export const VIDEO_SIZE_MESSAGE='Video must be 50 MB or smaller. Your current draft is unchanged.';
export function videoSizeAllowed(file){return Number.isSafeInteger(file?.size)&&file.size>0&&file.size<=VIDEO_MAX_BYTES;}
