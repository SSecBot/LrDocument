'use client';

import { useEffect } from 'react';

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), textarea, select, [contenteditable="true"]';

/**
 * Is an on-screen keyboard covering the page? Only while a text field has the focus, at normal zoom
 * (pinch zoom shrinks the visible area too), and when the covered part is keyboard-sized: a tablet
 * with a hardware keyboard shows at most a small shortcut bar, which must not count.
 */
export function isKeyboardOpen(): boolean {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null;
  if (!vv || vv.scale > 1.05) return false;
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || !el.matches(FIELD)) return false;
  return window.innerHeight - vv.height > Math.max(150, window.innerHeight * 0.18);
}

/**
 * On-screen keyboard on phones and tablets.
 *
 * Android (Chrome, Firefox) resizes the page itself (viewport `interactive-widget=resizes-content`,
 * see the root layout). iPhone / iPad do not: the keyboard covers the bottom of the page. There the
 * visible height is published as --vv-height with <html data-keyboard="true">, so the app shell
 * (.app-shell) shrinks to the area above the keyboard, and the focused field is scrolled into view
 * once, when the keyboard opens. Dialogs follow the same state (Modal.tsx).
 *
 * While the keyboard is up iOS can still pan the whole visible area (dragging past the end of the
 * text): the shell is then moved along with it, so it never slides away and leaves an empty band.
 */
export function KeyboardAware() {
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let frame = 0;
    let open = false;
    let height = 0;

    const reveal = () => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement) || !el.matches(FIELD) || !isKeyboardOpen()) return;
      const r = el.getBoundingClientRect();
      const top = vv.offsetTop + 8;
      const bottom = vv.offsetTop + vv.height - 8;
      // A tall field (the note editor) only needs its caret area visible, not the whole box.
      const covered = r.top < top || Math.min(r.bottom, r.top + 120) > bottom;
      if (covered) el.scrollIntoView({ block: r.height > vv.height / 2 ? 'start' : 'center' });
    };

    const apply = () => {
      frame = 0;
      const keyboard = isKeyboardOpen();
      const h = Math.round(vv.height);
      if (keyboard !== open) {
        open = keyboard;
        root.dataset.keyboard = String(keyboard);
        // Once, when it opens: bring the field above the keyboard.
        if (keyboard) {
          if (timer) clearTimeout(timer);
          timer = setTimeout(reveal, 120);
        }
      }
      if (keyboard && Math.abs(h - height) > 1) {
        height = h;
        root.style.setProperty('--vv-height', `${h}px`);
      } else if (!keyboard && height) {
        height = 0;
        root.style.removeProperty('--vv-height');
      }
      // Follow iOS' panning of the visible area (0 everywhere else).
      const shift = keyboard ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      document.querySelectorAll<HTMLElement>('.app-shell').forEach((el) => {
        el.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // Resize and scroll fire many times per frame while the keyboard animates: one update per frame.
    const update = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const onFocusChange = () => {
      // Focus moved: the keyboard may open (or a hardware keyboard keeps the page as it is).
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        apply();
        reveal();
      }, 350);
    };

    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    document.addEventListener('focusin', onFocusChange);
    document.addEventListener('focusout', update);
    apply();
    return () => {
      if (timer) clearTimeout(timer);
      if (frame) cancelAnimationFrame(frame);
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.removeEventListener('focusin', onFocusChange);
      document.removeEventListener('focusout', update);
      delete root.dataset.keyboard;
      root.style.removeProperty('--vv-height');
    };
  }, []);
  return null;
}
