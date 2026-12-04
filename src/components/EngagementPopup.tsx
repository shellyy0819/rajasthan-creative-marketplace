'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gaPopupCta, gaPopupDismiss, gaPopupView, type PopupDismissMethod, type PopupTrigger } from '@/lib/ga-events';
import { canResize, resizedUrl } from '@/lib/photo-sizes';
import { popupCopy, popupDelayMs, popupFor, readPopupMemory, rememberPopup, type PopupId, type PopupRole } from '@/lib/popup';
import type { PopupTile, PopupWorkshops } from '@/lib/popup-tiles';
import { SITE } from '@/lib/site';
import { ClassArt } from './class/ClassIllustration';
import './EngagementPopup.css';

/** Page views in this visit, and whether a popup was already shown in it (sessionStorage, so both end with the tab). */
const VIEWS = 'craftofy:popup-views';
const SHOWN = 'craftofy:popup-shown';
/** Anything open on the page that a popup must not sit on top of: the cookie question, another dialog. */
const BUSY = '.cookie-banner, [role="dialog"]';

const noStore = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
const local = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => { try { return window.localStorage; } catch { return noStore; } };
const session = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => { try { return window.sessionStorage; } catch { return noStore; } };

type Shown = { id: PopupId; trigger: PopupTrigger };
const NO_WORKSHOPS_INFO: PopupWorkshops = { active: true, tiles: [] };

/** A tile's picture: the workshop's own photo (resized when it is in our bucket, then as given). If it will not load, the topic illustration, with no tag. */
function Pic({ t }: { t: PopupTile }) {
  const sources = t.image ? (canResize(t.image) ? [resizedUrl(t.image, 480), t.image] : [t.image]) : [];
  const [step, setStep] = useState(0);
  const src = sources[step];
  return (
    <span className="popup-pic">
      {src
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setStep(s => s + 1)} />
        : <ClassArt title={t.title} kind={t.art} />}
      {src && t.host && <span className="popup-tag">by {t.host}</span>}
    </span>
  );
}

/** A link to the workshop, or (a past workshop, an idea) the same picture with no link. */
function Tile({ t, onOpen }: { t: PopupTile; onOpen: () => void }) {
  const body = <><Pic t={t} /><span className="popup-tile-title">{t.title}</span>{t.meta && <span className="popup-tile-meta">{t.meta}</span>}</>;
  return t.href
    ? <Link href={t.href} prefetch={false} className="popup-tile" onClick={onOpen}>{body}</Link>
    : <div className="popup-tile">{body}</div>;
}

/**
 * One friendly popup per visit that invites a person to do something (see workshops, host one, open a stall, see what is trending). It offers no savings.
 * Which one, where and when is decided in `lib/popup.ts`; this component only waits, shows it, reports it to GA4 and gets out of the way.
 * Sellers and admins never see it. It waits while the cookie question or another dialog is open.
 * It has no close icon: No thanks, Escape and a click on the backdrop close it.
 * `workshops` comes from the server (lib/popup-workshops.ts): whether any workshop is on (false puts "Host a workshop" on top) and up to three pictures of
 * workshops, shown in the workshops popup only.
 */
export function EngagementPopup({ workshops = NO_WORKSHOPS_INFO }: { workshops?: PopupWorkshops }) {
  const path = usePathname();
  const { data, status } = useSession();
  const user = data?.user as { name?: string | null; role?: string } | undefined;
  const role: PopupRole = !user ? 'visitor' : user.role === 'seller' || user.role === 'admin' ? user.role : 'customer';
  const [shown, setShown] = useState<Shown | null>(null);
  const views = useRef(0);
  const counted = useRef<string | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(null);

  // One more page in this visit (once per address, even if React runs the effect twice).
  useEffect(() => {
    if (counted.current === path) return;
    counted.current = path;
    const n = (Number(session().getItem(VIEWS)) || 0) + 1;
    try { session().setItem(VIEWS, String(n)); } catch { /* fine */ }
    views.current = n;
  }, [path]);

  useEffect(() => {
    if (status === 'loading' || shown || session().getItem(SHOWN)) return;
    const eligible = () => popupFor({ path, role, now: Date.now(), memory: readPopupMemory(local()) });
    if (!eligible()) return;
    let timer: ReturnType<typeof setTimeout>;
    const attempt = () => {
      if (document.querySelector(BUSY)) { timer = setTimeout(attempt, 1_000); return; }
      const id = eligible();
      if (!id) return;
      const trigger: PopupTrigger = views.current >= 2 ? 'second_page' : 'timer';
      try { session().setItem(SHOWN, '1'); } catch { /* fine */ }
      setShown({ id, trigger });
      gaPopupView(id, trigger);
    };
    timer = setTimeout(attempt, popupDelayMs(views.current));
    return () => clearTimeout(timer);
  }, [path, role, status, shown]);

  const giveBackFocus = () => { const el = before.current; before.current = null; if (el instanceof HTMLElement && el.isConnected) el.focus(); };
  const close = useCallback((method: PopupDismissMethod) => {
    if (!shown) return;
    gaPopupDismiss(shown.id, method);
    rememberPopup(local(), shown.id, Date.now());
    setShown(null);
    giveBackFocus();
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    before.current = document.activeElement;
    card.current?.querySelector<HTMLElement>('a.primary')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close('escape'); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [shown, close]);

  if (!shown) return null;
  const copy = popupCopy(shown.id, user?.name ?? undefined, { workshopsActive: workshops.active });
  const tiles = shown.id === 'workshops' ? workshops.tiles : [];
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const items = Array.from(card.current?.querySelectorAll<HTMLElement>('a[href], button') ?? []);
    const first = items[0], last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="admin-modal popup-backdrop" onClick={e => { if (e.target === e.currentTarget) close('backdrop'); }}>
      <div ref={card} role="dialog" aria-modal="true" aria-labelledby="popup-title" aria-describedby="popup-lead" className={`popup-card${tiles.length ? ' popup-wide' : ''}`} onKeyDown={trap}>
        <div className="mc-awning" aria-hidden="true"><i /><b /></div>
        <div className="popup-body">
          <p className="popup-brand">{SITE.name}</p>
          {tiles.length > 0 && (
            <div className="popup-tiles">
              {tiles.map(t => (
                <Tile key={`${t.kind}-${t.id}-${t.title}`} t={t}
                  onOpen={() => { gaPopupCta(shown.id, 'workshop_tile', t.id); rememberPopup(local(), shown.id, Date.now()); setShown(null); }} />
              ))}
            </div>
          )}
          {copy.eyebrow && <p className="popup-eyebrow">{copy.eyebrow}</p>}
          <h2 id="popup-title">{copy.title}</h2>
          <p id="popup-lead" className="popup-lead">{copy.lead}</p>
          {copy.ctas.map(c => (
            <Link key={c.id} href={c.href} prefetch={false} className={`button ${c.kind === 'primary' ? 'primary' : 'outline'} popup-cta`}
              onClick={() => { gaPopupCta(shown.id, c.id); rememberPopup(local(), shown.id, Date.now()); setShown(null); }}>
              {c.label}
            </Link>
          ))}
          <button type="button" className="popup-dismiss" onClick={() => close('no_thanks')}>{copy.dismiss}</button>
        </div>
      </div>
    </div>
  );
}
