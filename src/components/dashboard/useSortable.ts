'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { key, type Col, type Hit, type Slot } from './layout';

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
  startOrder: Slot[];
  /** The layout while dragging. */
  live: Slot[];
  /** No new swap until the neighbours finished moving (stops two items of different size swapping back and forth). */
  lockUntil: number;
  frame: number;
  /** Removes the listeners this drag added. */
  off: () => void;
}

/**
 * Drag-to-reorder for the Genel bakış sections (see layout.ts), with mouse, finger and pen alike (pointer events). Dragging starts
 * only on a handle (`touch-action: none` there), so the page still scrolls with a finger anywhere else.
 * The card follows the pointer 1:1; the others slide to their new places (FLIP); near the top or bottom of
 * the scroll area the page scrolls along. `move` decides the new layout for what is under the pointer: a
 * card (its upper or lower half) or the empty end of a column (`zoneRef`). Reported once, on drop; Escape
 * cancels.
 */
export function useSortable<S extends Slot>(
  list: S[],
  onCommit: (list: S[]) => void,
  scroller: React.RefObject<HTMLElement | null>,
  move: (list: S[], id: string, hit: Hit) => S[]
) {
  const [liveOrder, setLiveOrder] = useState<S[] | null>(null);
  const order = liveOrder ?? list;
  const items = useRef(new Map<string, HTMLElement>());
  const zones = useRef(new Map<HTMLElement, { col: Col; lastId: string }>());
  const drag = useRef<Drag | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const place = (d: Drag) => {
    // Moving to the other column mounts the card anew: carry on with the new element.
    const now = items.current.get(d.id);
    if (now && now !== d.el) {
      d.el = now;
      d.tx = d.ty = 0;
      now.style.transition = 'none';
      now.style.zIndex = '20';
    }
    const r = d.el.getBoundingClientRect();
    d.tx = d.x - d.grabX - (r.left - d.tx);
    d.ty = d.y - d.grabY - (r.top - d.ty);
    d.el.style.transform = `translate3d(${d.tx}px, ${d.ty}px, 0)`;
  };

  const reorder = (d: Drag) => {
    if (performance.now() < d.lockUntil) return;
    const inside = (r: DOMRect) => d.x >= r.left && d.x <= r.right && d.y >= r.top && d.y <= r.bottom;
    let hit: Hit | null = null;
    items.current.forEach((el, id) => {
      if (id === d.id || hit) return;
      const r = el.getBoundingClientRect();
      if (inside(r)) hit = { kind: 'item', id, after: d.y > r.top + r.height / 2 };
    });
    // A column's empty end: below its last card (not the gaps between cards).
    if (!hit)
      zones.current.forEach((z, el) => {
        const r = el.getBoundingClientRect();
        if (hit || !inside(r)) return;
        const last = Math.max(r.top, ...[...items.current].filter(([id, c]) => id !== d.id && el.contains(c)).map(([, c]) => c.getBoundingClientRect().bottom));
        if (d.y > last) hit = { ...z, kind: 'zone' };
      });
    if (!hit) return;
    const next = move(d.live as S[], d.id, hit);
    if (key(next) === key(d.live)) return;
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
  }, [key(order)]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (commit && key(d.live) !== key(d.startOrder)) onCommit(d.live as S[]);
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

  /** A column of a band: dropping below its last card puts the card at the column's end. */
  const zoneRef = (col: Col, lastId: string) => (el: HTMLElement | null) => {
    if (!el) return;
    for (const k of [...zones.current.keys()]) if (!k.isConnected) zones.current.delete(k);
    zones.current.set(el, { col, lastId });
  };

  return { order, draggingId, itemRef, zoneRef, handleProps };
}
