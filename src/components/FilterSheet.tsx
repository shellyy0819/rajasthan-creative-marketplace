'use client';
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';

const PHONE = '(max-width: 700px)';

/** True on a phone-width screen (700px and below, where the filter dropdowns move into a sheet). False on the server and before mount. */
export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE);
    if (!mq) return;
    const read = () => setPhone(mq.matches);
    read();
    mq.addEventListener?.('change', read);
    return () => mq.removeEventListener?.('change', read);
  }, []);
  return phone;
}

/**
 * The filter dropdowns. On a laptop this wrapper draws nothing (its children sit in the filter row as before). On a phone it is a bottom
 * sheet: opened from the Filters button, a dialog that traps Tab, closes on Escape, the backdrop or the done button, and hands focus
 * back to the button that opened it.
 */
export function FilterSheet({ open, onClose, onClear, doneLabel, restoreFocus, children }: {
  open: boolean; onClose: () => void; onClear: () => void; doneLabel: string; restoreFocus: RefObject<HTMLElement | null>; children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // The latest close handler, so the effect below runs only when the sheet opens or closes (not on every result that arrives).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const back = restoreFocus.current;
    panel.current?.focus({ preventScroll: true });
    const scroll = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const stops = [...panel.current.querySelectorAll<HTMLElement>('select, button:not([disabled])')];
      if (stops.length === 0) return;
      const first = stops[0], last = stops[stops.length - 1], now = document.activeElement;
      if (e.shiftKey && (now === first || now === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = scroll; back?.focus(); };
  }, [open, restoreFocus]);

  return (
    <div className={`filter-sheet${open ? ' is-open' : ''}`}>
      <div className="filter-sheet-backdrop" onClick={onClose} aria-hidden="true" />
      <div ref={panel} className="filter-sheet-panel" tabIndex={-1} {...(open ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': titleId } : {})}>
        <span className="filter-sheet-handle" aria-hidden="true" />
        <div className="filter-sheet-head">
          <h2 id={titleId}>Filters</h2>
          <button type="button" className="filter-sheet-clear" onClick={onClear}>Clear filters</button>
        </div>
        <div className="filter-sheet-fields">{children}</div>
        <button type="button" className="filter-sheet-done" onClick={onClose}>{doneLabel}</button>
      </div>
    </div>
  );
}
