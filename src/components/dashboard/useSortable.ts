'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { moveIdTo } from '@/lib/preferences';

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';
const EDGE = 64; // px from the scroll area's edge where dragging scrolls it

interface Drag {
  id: string;
  el: HTMLElement;
  handle: HTMLElement;
  pointerId: number;
  /** Pointer, and where on the item it grabbed (viewport px). */
  x: number;
  y: number;
  grabX: number;
  grabY: number;
  /** The translate applied to the dragged item now. */
  tx: number;
  ty: number;
  startOrder: string[];
  /** The order while dragging. */
  live: string[];
  /** No new swap until the neighbours finished moving (stops two items of different size swapping back and forth). */
  lockUntil: number;
  frame: number;
  /** Removes the listeners this drag added. */
  off: () => void;
}

/**
 * Drag-to-reorder for a grid of cards, with mouse, finger and pen alike (pointer events). Dragging starts
 * only on a handle (`touch-action: none` there), so the page still scrolls with a finger anywhere else.
 * The card follows the pointer 1:1; the others slide to their new places (FLIP); near the top or bottom of
 * the scroll area the page scrolls along. The order is reported once, on drop; Escape cancels.
 */
export function useSortable(ids: string[], onCommit: (ids: string[]) => void, scroller: React.RefObject<HTMLElement | null>) {
  const [liveOrder, setLiveOrder] = useState<string[] | null>(null);
  const order = liveOrder ?? ids;
  const items = useRef(new Map<string, HTMLElement>());
  const drag = useRef<Drag | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const place = (d: Drag) => {
    const r = d.el.getBoundingClientRect();
    d.tx = d.x - d.grabX - (r.left - d.tx);
    d.ty = d.y - d.grabY - (r.top - d.ty);
    d.el.style.transform = `translate3d(${d.tx}px, ${d.ty}px, 0)`;
  };

  const reorder = (d: Drag) => {
    if (performance.now() < d.lockUntil) return;
    let target: string | null = null;
    items.current.forEach((el, id) => {
      if (id === d.id || target) return;
      const r = el.getBoundingClientRect();
      if (d.x >= r.left && d.x <= r.right && d.y >= r.top && d.y <= r.bottom) target = id;
    });
    if (!target) return;
    const next = moveIdTo(d.live, d.id, target);
    if (next.join() === d.live.join()) return;
    // Measure everyone before React moves them (FLIP "first").
    before.current = new Map([...items.current].map(([id, el]) => [id, el.getBoundingClientRect()]));
    d.lockUntil = performance.now() + 220;
    d.live = next;
    setLiveOrder(next);
  };

  // FLIP "last, invert, play" after an order change, and keep the dragged card under the pointer.
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    const d = drag.current;
    if (prev) {
      items.current.forEach((el, id) => {
        if (d && id === d.id) return;
        const a = prev.get(id);
        if (!a) return;
        const b = el.getBoundingClientRect();
        const dx = a.left - b.left;
        const dy = a.top - b.top;
        if (!dx && !dy) return;
        el.style.transition = 'none';
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
        requestAnimationFrame(() => {
          el.style.transition = `transform 200ms ${EASE}`;
          el.style.transform = '';
        });
      });
    }
    if (d) place(d);
  }, [order.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const autoScroll = () => {
    const d = drag.current;
    const box = scroller.current;
    if (!d || !box) return;
    const r = box.getBoundingClientRect();
    const speed = d.y < r.top + EDGE ? -(r.top + EDGE - d.y) / 4 : d.y > r.bottom - EDGE ? (d.y - (r.bottom - EDGE)) / 4 : 0;
    if (speed) {
      box.scrollBy(0, Math.max(-24, Math.min(24, speed)));
      place(d);
      reorder(d);
    }
    d.frame = requestAnimationFrame(autoScroll);
  };

  const end = (commit: boolean) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    cancelAnimationFrame(d.frame);
    d.off();
    if (d.handle.hasPointerCapture(d.pointerId)) d.handle.releasePointerCapture(d.pointerId);
    // Settle into the slot.
    d.el.style.transition = `transform 200ms ${EASE}`;
    d.el.style.transform = '';
    d.el.style.zIndex = '';
    setDraggingId(null);
    setLiveOrder(null);
    if (commit && d.live.join() !== d.startOrder.join()) onCommit(d.live);
  };

  const handleProps = (id: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      // One drag at a time: a second finger does not take over.
      if (drag.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const el = items.current.get(id);
      if (!el) return;
      e.preventDefault();
      const handle = e.currentTarget;
      handle.setPointerCapture(e.pointerId);
      const r = el.getBoundingClientRect();
      el.style.transition = 'none';
      el.style.zIndex = '20';
      drag.current = {
        id,
        el,
        handle,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        grabX: e.clientX - r.left,
        grabY: e.clientY - r.top,
        tx: 0,
        ty: 0,
        startOrder: order,
        live: order,
        lockUntil: 0,
        frame: 0,
        off: () => {},
      };
      const onMove = (ev: PointerEvent) => {
        const d = drag.current;
        if (!d || ev.pointerId !== d.pointerId) return;
        d.x = ev.clientX;
        d.y = ev.clientY;
        place(d);
        reorder(d);
      };
      const onUp = (ev: PointerEvent) => drag.current?.pointerId === ev.pointerId && end(true);
      const onCancel = (ev: PointerEvent) => drag.current?.pointerId === ev.pointerId && end(false);
      const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && end(false);
      // On window, not the handle: when React moves the dragged card in the DOM the handle loses pointer
      // capture, and its own listeners would then miss the drop.
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
      window.addEventListener('keydown', onKey);
      drag.current.off = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        window.removeEventListener('keydown', onKey);
      };
      drag.current.frame = requestAnimationFrame(autoScroll);
      setDraggingId(id);
    },
    style: { touchAction: 'none' as const },
  });

  // Leaving the page mid-drag (a shortcut, a notification) drops the drag and its listeners.
  useEffect(
    () => () => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      cancelAnimationFrame(d.frame);
      d.off();
    },
    []
  );

  const itemRef = (id: string) => (el: HTMLElement | null) => {
    if (el) items.current.set(id, el);
    else items.current.delete(id);
  };

  return { order, draggingId, itemRef, handleProps };
}
