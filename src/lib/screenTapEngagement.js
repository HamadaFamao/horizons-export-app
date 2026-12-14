export const SCREEN_TAP_MAX_MOVE_PX = 12;

export const INTERACTIVE_TAP_SELECTOR = [
  'button',
  'a',
  'input',
  'select',
  'textarea',
  'label',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="dialog"]',
  '[aria-modal="true"]',
  '[contenteditable="true"]',
  '[data-no-screen-tap]',
  '.live-tools-sheet',
  '.live-unified-topbar',
  '.live-top-metrics-bar',
  '.live-feature-pills',
  '.live-chat-composer',
  '.live-chat-dock form',
  '.live-poll-card',
  '.live-gift-goal-bar',
  '.live-invitation-banner',
  '.live-primary-controls',
  '.live-tools-nav',
  '.live-screen-pip',
].join(', ');

export function isInteractiveTapTarget(target) {
  if (!target) return true;
  if (typeof target.closest !== 'function') return false;
  return Boolean(target.closest(INTERACTIVE_TAP_SELECTOR));
}

export function isWithinTapMoveThreshold(startPoint, endPoint, maxPx = SCREEN_TAP_MAX_MOVE_PX) {
  if (!startPoint || !endPoint) return true;
  return Math.hypot(endPoint.x - startPoint.x, endPoint.y - startPoint.y) <= maxPx;
}

export function shouldTriggerScreenEngagementTap({
  target,
  startPoint,
  endPoint,
  selectedText = '',
}) {
  if (String(selectedText || '').trim().length > 0) return false;
  if (isInteractiveTapTarget(target)) return false;
  if (!isWithinTapMoveThreshold(startPoint, endPoint)) return false;
  return true;
}
