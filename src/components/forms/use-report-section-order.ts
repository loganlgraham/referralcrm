'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { DASHBOARD_REPORT_METRICS, type DashboardReportMetricId } from '@/lib/dashboard-report-config';
import { moveReportSection } from '@/lib/report-section-order';

const SECTION_NAMES = new Map(DASHBOARD_REPORT_METRICS.map((metric) => [metric.id, metric.label]));

type DragPosition = {
  section: DashboardReportMetricId;
  before: DashboardReportMetricId | null;
  clientX: number;
  clientY: number;
};

/** Pointer capture keeps the grip usable on mouse, pen, and touch without dragging inputs. */
export function useReportSectionOrder(
  sections: DashboardReportMetricId[],
  onChange: (sections: DashboardReportMetricId[]) => void
) {
  const rowRefs = useRef(new Map<DashboardReportMetricId, HTMLDivElement>());
  const cleanupRef = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<DragPosition | null>(null);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => () => cleanupRef.current?.(), []);

  const announcePosition = (section: DashboardReportMetricId, index: number) => {
    setAnnouncement(`${SECTION_NAMES.get(section)} moved to position ${index + 1} of ${sections.length}.`);
  };

  const moveWithKeyboard = (event: KeyboardEvent<HTMLButtonElement>, section: DashboardReportMetricId) => {
    const currentIndex = sections.indexOf(section);
    let targetIndex: number;
    switch (event.key) {
      case 'ArrowUp': targetIndex = Math.max(0, currentIndex - 1); break;
      case 'ArrowDown': targetIndex = Math.min(sections.length - 1, currentIndex + 1); break;
      case 'Home': targetIndex = 0; break;
      case 'End': targetIndex = sections.length - 1; break;
      default: return;
    }
    event.preventDefault();
    if (cleanupRef.current || targetIndex === currentIndex) return;
    const handle = event.currentTarget;
    onChange(moveReportSection(sections, section, targetIndex));
    announcePosition(section, targetIndex);
    requestAnimationFrame(() => {
      handle.focus({ preventScroll: true });
      handle.scrollIntoView({ block: 'nearest' });
    });
  };

  const startDrag = (event: PointerEvent<HTMLButtonElement>, section: DashboardReportMetricId) => {
    if (event.button !== 0 || sections.length < 2 || !event.isPrimary) return;
    event.preventDefault();
    cleanupRef.current?.();
    const handle = event.currentTarget;
    const pointerId = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const remaining = sections.filter((item) => item !== section);
    const originalIndex = sections.indexOf(section);
    let targetIndex = originalIndex;
    let pointerX = startX;
    let pointerY = startY;
    let active = false;
    let animationFrame = 0;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    handle.focus({ preventScroll: true });
    handle.setPointerCapture?.(pointerId);

    const updateTarget = () => {
      targetIndex = remaining.findIndex((item) => {
        const bounds = rowRefs.current.get(item)?.getBoundingClientRect();
        return bounds && pointerY < bounds.top + bounds.height / 2;
      });
      if (targetIndex === -1) targetIndex = remaining.length;
      setDrag({ section, before: remaining[targetIndex] ?? null, clientX: pointerX, clientY: pointerY });
    };

    const scrollAtEdge = () => {
      if (active) {
        const edge = 72;
        const speed = pointerY < edge
          ? -Math.ceil((edge - Math.max(pointerY, 0)) / 6)
          : pointerY > window.innerHeight - edge
            ? Math.ceil((Math.min(pointerY, window.innerHeight) - (window.innerHeight - edge)) / 6)
            : 0;
        if (speed !== 0) {
          window.scrollBy(0, speed);
          updateTarget();
        }
      }
      animationFrame = requestAnimationFrame(scrollAtEdge);
    };

    const onPointerMove = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      pointer.preventDefault();
      pointerX = pointer.clientX;
      pointerY = pointer.clientY;
      if (!active && Math.hypot(pointerX - startX, pointerY - startY) < 5) return;
      if (!active) {
        active = true;
        setAnnouncement(`Moving ${SECTION_NAMES.get(section)}. Release to place it, or press Escape to cancel.`);
      }
      updateTarget();
    };

    const finish = (cancelled: boolean) => {
      cleanup();
      setDrag(null);
      if (!active) return;
      if (cancelled) {
        setAnnouncement(`Move cancelled. ${SECTION_NAMES.get(section)} stays in position ${originalIndex + 1}.`);
      } else {
        onChange(moveReportSection(sections, section, targetIndex));
        announcePosition(section, targetIndex);
      }
      requestAnimationFrame(() => handle.focus({ preventScroll: true }));
    };
    const onPointerUp = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return;
      if (active) {
        pointerX = pointer.clientX;
        pointerY = pointer.clientY;
        updateTarget();
      }
      finish(false);
    };
    const onPointerCancel = (pointer: globalThis.PointerEvent) => { if (pointer.pointerId === pointerId) finish(true); };
    const onLostCapture = (pointer: globalThis.PointerEvent) => { if (pointer.pointerId === pointerId) finish(true); };
    const onKeyDown = (key: globalThis.KeyboardEvent) => {
      if (key.key === 'Escape') { key.preventDefault(); finish(true); }
    };
    const onWindowBlur = () => finish(true);

    const cleanup = () => {
      cancelAnimationFrame(animationFrame);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', onWindowBlur);
      handle.removeEventListener('lostpointercapture', onLostCapture);
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
      document.body.style.userSelect = previousUserSelect;
      cleanupRef.current = null;
    };
    cleanupRef.current = cleanup;
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', onWindowBlur);
    handle.addEventListener('lostpointercapture', onLostCapture);
    animationFrame = requestAnimationFrame(scrollAtEdge);
  };

  return { rowRefs, drag, announcement, startDrag, moveWithKeyboard };
}
