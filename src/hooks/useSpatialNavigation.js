import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const EDITABLE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="slider"]',
  '[role="spinbutton"]',
].join(',');
const MEDIA_SELECTOR = 'video, audio, iframe, media-player, [data-media-player]';
const MODAL_SELECTOR = '[role="dialog"][aria-modal="true"]';
const TV_USER_AGENT = /SMART-TV|SmartTV|Tizen|webOS|NetCast|BRAVIA|Roku|HbbTV|Google TV|Apple TV|AFT[A-Z0-9]*/i;
const KEY_DIRECTIONS = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
const LEGACY_ARROW_KEYS = {
  37: 'left',
  38: 'up',
  39: 'right',
  40: 'down',
};

function isFocusableVisible(element) {
  if (
    element.tabIndex < 0 ||
    element.matches(':disabled') ||
    element.getAttribute('aria-disabled') === 'true' ||
    element.closest('[aria-hidden="true"], [inert]')
  ) {
    return false;
  }

  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  return style.display !== 'none' &&
    style.visibility !== 'hidden' &&
    rect.width > 0 &&
    rect.height > 0;
}

function findDirectionalTarget(current, candidates, direction) {
  const currentRect = current.getBoundingClientRect();
  const currentX = currentRect.left + currentRect.width / 2;
  const currentY = currentRect.top + currentRect.height / 2;
  let target = null;
  let closestScore = Infinity;

  for (const candidate of candidates) {
    if (candidate === current) continue;

    const rect = candidate.getBoundingClientRect();
    const deltaX = rect.left + rect.width / 2 - currentX;
    const deltaY = rect.top + rect.height / 2 - currentY;
    const primary = direction === 'left' ? -deltaX
      : direction === 'right' ? deltaX
        : direction === 'up' ? -deltaY
          : deltaY;
    const secondary = direction === 'left' || direction === 'right'
      ? Math.abs(deltaY)
      : Math.abs(deltaX);

    if (primary <= 0) continue;
    const score = primary + secondary * 2;
    if (score < closestScore) {
      target = candidate;
      closestScore = score;
    }
  }

  return target;
}

export default function useSpatialNavigation() {
  useEffect(() => {
    const onKeyDown = (event) => {
      const direction = KEY_DIRECTIONS[event.key] || LEGACY_ARROW_KEYS[event.keyCode];
      if (!direction || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

      const target = event.target instanceof Element ? event.target : null;
      const active = document.activeElement;
      if (
        target?.closest(`${EDITABLE_SELECTOR}, ${MEDIA_SELECTOR}`) ||
        active?.closest(`${EDITABLE_SELECTOR}, ${MEDIA_SELECTOR}`)
      ) {
        return;
      }

      // Avoid changing normal desktop arrow-key scrolling.
      const noHoverInput = typeof window.matchMedia === 'function' &&
        window.matchMedia('(hover: none)').matches;
      const userAgent = navigator.userAgent || '';
      const tvBrowser = TV_USER_AGENT.test(userAgent) || /Android[^)]*\bTV\b/i.test(userAgent);
      if (!noHoverInput && !tvBrowser) return;

      const menu = active?.closest('[role="listbox"], [role="menu"]');
      const modal = active?.closest(MODAL_SELECTOR) || document.querySelector(MODAL_SELECTOR);
      const scope = menu || modal || document;
      const candidates = Array.from(scope.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter(isFocusableVisible);
      if (!candidates.length) return;

      const current = candidates.includes(active) ? active : null;
      const next = current
        ? findDirectionalTarget(current, candidates, direction)
        : candidates[0];
      if (!next) return;

      event.preventDefault();
      next.focus();
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
}
