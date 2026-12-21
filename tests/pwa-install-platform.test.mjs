import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { detectPwaPlatform, isIosPlatform } from '../src/lib/pwaInstallPlatform.js';

const ROOT = process.cwd();
const read = (relPath) => fs.readFileSync(path.join(ROOT, relPath), 'utf8').replaceAll('\r', '');

test('detectPwaPlatform differentiates iOS Safari, iOS Chrome/Edge, iOS in-app browsers, and non-iOS platforms', () => {
  // iPhone Safari
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  assert.equal(detectPwaPlatform(iphoneSafari, 'iPhone', 5), 'ios-safari');
  assert.equal(isIosPlatform('ios-safari'), true);

  // iPadOS Safari (MacIntel + touch)
  const ipadSafari =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
  assert.equal(detectPwaPlatform(ipadSafari, 'MacIntel', 5), 'ios-safari');

  // iOS in-app browsers (WhatsApp, Instagram, Facebook, TikTok)
  assert.equal(detectPwaPlatform(`${iphoneSafari} WhatsApp/2.24`, 'iPhone', 5), 'ios-in-app');
  assert.equal(detectPwaPlatform(`${iphoneSafari} Instagram 350.0`, 'iPhone', 5), 'ios-in-app');
  assert.equal(detectPwaPlatform(`${iphoneSafari} FBAN/FBIOS;FBAV/480.0`, 'iPhone', 5), 'ios-in-app');
  assert.equal(detectPwaPlatform(`${iphoneSafari} BytedanceWebview`, 'iPhone', 5), 'ios-in-app');
  assert.equal(isIosPlatform('ios-in-app'), true);

  // iOS Chrome & Edge
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.0.0 Mobile/15E148 Safari/604.1',
      'iPhone',
      5
    ),
    'ios-chrome'
  );
  assert.equal(
    detectPwaPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) EdgiOS/131.0 Mobile/15E148 Safari/604.1',
      'iPhone',
      5
    ),
    'ios-chrome'
  );
  assert.equal(isIosPlatform('ios-chrome'), true);

  // Non-iOS platforms
  assert.equal(
    detectPwaPlatform('Mozilla/5.0 (Linux; Android 14) SamsungBrowser/25.0 Chrome/121.0', 'Linux armv8l', 5),
    'samsung'
  );
  assert.equal(
    detectPwaPlatform('Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile', 'Linux armv8l', 5),
    'android-chrome'
  );
  assert.equal(
    detectPwaPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36', 'Win32', 0),
    'desktop-chrome'
  );
  assert.equal(detectPwaPlatform('Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0', 'Linux', 0), 'generic');
  assert.equal(isIosPlatform('android-chrome'), false);
});

test('PwaInstallButton uses smart iOS browser guidance, copy-link CTA, and clean Install label', () => {
  const src = read('src/components/PwaInstallButton.jsx');
  assert.match(src, /detectPwaPlatform/);
  assert.match(src, /pwa-ios-in-app-notice/);
  assert.match(src, /pwa-ios-copy-link-btn/);
  assert.match(src, /pwa-ios-safari-pointer/);
  assert.match(src, /'ios-chrome'/);
  assert.match(src, /'ios-safari'/);
  assert.doesNotMatch(src, /installHelpShort/);
});
