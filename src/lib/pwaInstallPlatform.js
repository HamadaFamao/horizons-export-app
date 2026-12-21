const IOS_IN_APP_RE =
  /FBAN|FBAV|Instagram|WhatsApp|Snapchat|TikTok|BytedanceWebview|musical_ly|Line\/|Twitter|LinkedInApp|MicroMessenger|Pinterest/i;
const IOS_ALT_BROWSER_RE = /CriOS|EdgiOS|FxiOS/i;

export function detectPwaPlatform(userAgent = '', platform = '', maxTouchPoints = 0) {
  const ua = String(userAgent || '');
  const plat = String(platform || '');
  const touches = Number(maxTouchPoints) || 0;

  const isIOS = /iPad|iPhone|iPod/.test(ua) || (plat === 'MacIntel' && touches > 1);
  if (isIOS) {
    if (IOS_IN_APP_RE.test(ua)) return 'ios-in-app';
    if (IOS_ALT_BROWSER_RE.test(ua)) return 'ios-chrome';
    return 'ios-safari';
  }

  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Android/i.test(ua)) return 'android-chrome';
  if (/Chrome|Chromium|Edg\//i.test(ua)) return 'desktop-chrome';

  return 'generic';
}

export function isIosPlatform(detectedPlatform = '') {
  return String(detectedPlatform || '').startsWith('ios-');
}
