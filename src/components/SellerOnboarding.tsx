'use client';
import { gaSignUp } from '@/lib/ga-events';
import { useCallback, useEffect, useRef, useState } from 'react';
import { signIn } from 'next-auth/react';
import { Toast, ERROR_TOAST_MS, TOAST_MS, type ToastState } from '@/components/Toast';
import { EMPTY_CRAFT, ORDER, StepCraft, sanitizeCraft, toastText, type Craft } from '@/components/onboarding/StepCraft';
import { Stepper } from '@/components/onboarding/Stepper';
import { OnboardingDone } from '@/components/onboarding/OnboardingDone';
import { DraftNoticeDialog } from '@/components/onboarding/DraftNoticeDialog';
import { INSTAGRAM_OR_WEBSITE_ERROR, validateFullName, validateMobile, type FieldErrors, type OnboardingInput } from '@/lib/onboarding-validate';

export type SellerOnboardingProps = {
  initialName: string; initialEmail: string; postsUrl: string; postsUrlNew: string;
};

export const DRAFT_KEY = 'craftofy.onboarding';
export type Draft = { email?: string; step: 1 | 2; fullName?: string; mobile?: string; craft?: Craft };

export function loadDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch { return null; }
}
export function saveDraft(d: Draft) {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* storage blocked: the draft just is not kept */ }
}

type Errors = { fullName?: string; mobile?: string; craft?: Craft };

const STEP1_KEYS = ['fullName', 'mobile'];
const STEP2_KEYS = ['brandName', 'category', 'description', 'cityRef', 'instagram', 'website', 'logoUrl', 'contactMethods', 'whatsapp'];
const RETRY = 'Something went wrong. Please try again.';

export function SellerOnboarding({ initialName, initialEmail, postsUrl, postsUrlNew }: SellerOnboardingProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState(initialName);
  const [mobile, setMobile] = useState('');
  const [craft, setCraftState] = useState<Craft>(EMPTY_CRAFT);
  const craftRef = useRef<Craft>(EMPTY_CRAFT); // latest value: an upload finishing later must not overwrite newer typing
  const setCraft = (c: Craft) => { craftRef.current = c; setCraftState(c); };
  const [errors, setErrors] = useState<Errors>({});
  const nameRef = useRef<HTMLInputElement>(null);
  const mobileRef = useRef<HTMLInputElement>(null);
  const touched = useRef(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  // Every message is ONE toast at a time (red for an error, green for a success); nothing is written under the fields.
  const [toast, setToast] = useState<ToastState>(null);
  const notify = useCallback((kind: 'success' | 'error', text: string) => setToast({ id: Date.now() + Math.random(), kind, text }), []);
  const closeToast = useCallback(() => setToast(null), []);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const pendingFocus = useRef<'fullName' | 'mobile' | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const pendingPayload = useRef<OnboardingInput | null>(null); // validated payload waiting for the maker to confirm the draft notice
  const cardRef = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState<{ name: string } | null>(null);

  // Restore once on mount. Idempotent (safe under StrictMode double-effects): it only reads, never writes, and
  // skips a draft from another account or anything the user has already typed.
  useEffect(() => {
    if (touched.current) return;
    const d = loadDraft();
    if (touched.current || !d || d.email !== initialEmail) return; // re-check: an edit may land while the draft is being read
    if (typeof d.fullName === 'string') setFullName(d.fullName);
    if (typeof d.mobile === 'string') setMobile(d.mobile);
    if (d.craft !== undefined) setCraft(sanitizeCraft(d.craft));
    if (d.step === 2) setStep(2);
  }, [initialEmail]);

  // Continue and Back unmount the pressed button, so focus would drop to the page: move it to the new step's heading instead.
  // Only after the maker moved on their own, never on first mount or draft restore.
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    cardRef.current?.querySelector<HTMLElement>('h1')?.focus();
  }, [step]);

  // After a 422 sent the seller back to step 1, focus the first offending field once it is on screen.
  useEffect(() => {
    if (step !== 1 || !pendingFocus.current) return;
    const el = pendingFocus.current === 'fullName' ? nameRef.current : mobileRef.current;
    pendingFocus.current = null;
    el?.scrollIntoView?.({ block: 'center' });
    el?.focus();
  }, [step]);

  // Drafts are written from event handlers only, never from an effect.
  // An edit clears the server error of the field(s) it touched only; other fields' errors stay until their own edit.
  // The top banner goes away on any edit.
  function persist(patch: Partial<Draft>, edited: string[] = []) {
    touched.current = true;
    if (edited.length) setServerErrors(e => (edited.some(k => k in e) ? Object.fromEntries(Object.entries(e).filter(([k]) => !edited.includes(k))) : e));
    setToast(null);
    saveDraft({ email: initialEmail, step, fullName, mobile, craft: craftRef.current, ...patch });
  }

  const nameError = (v: string) => { const r = validateFullName(v); return r.ok ? undefined : r.error; };
  const mobileError = (v: string) => { const r = validateMobile(v); return r.ok ? undefined : r.error; };

  function onName(v: string) {
    setFullName(v);
    persist({ fullName: v }, ['fullName']);
    if (errors.fullName && !nameError(v)) setErrors(e => ({ ...e, fullName: undefined }));
  }
  function onMobile(v: string) {
    setMobile(v);
    persist({ mobile: v }, ['mobile']);
    if (errors.mobile && !mobileError(v)) setErrors(e => ({ ...e, mobile: undefined }));
  }
  function onCraft(patch: Partial<Craft>) {
    const merged = { ...craftRef.current, ...patch };
    setCraft(merged);
    // The server says "Instagram or website" once, under Instagram, but it belongs to both fields: editing either one clears it.
    const sharedLinkError = serverErrors.instagram === INSTAGRAM_OR_WEBSITE_ERROR;
    const keyOf: Record<string, string[]> = { city: ['cityRef'], sameAsMobile: ['whatsapp'], newCategory: ['category'], contactMethods: ['contactMethods', 'whatsapp'], ...(sharedLinkError ? { website: ['website', 'instagram'] } : {}) };
    persist({ craft: merged }, Object.keys(patch).flatMap(k => keyOf[k] ?? [k]));
  }
  async function submit(payload: OnboardingInput) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setToast(null);
    let keepLocked = false; // a 401 redirect is under way: the button stays disabled until the page leaves
    try {
      let res: Response;
      try {
        res = await fetch('/api/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      } catch { notify('error', 'We could not reach Craftofy. Check your connection and try again.'); return; }
      let body: { errors?: unknown; error?: unknown } | null = null;
      try { body = await res.json(); } catch { /* not JSON */ }
      if (res.status === 200 && body) {
        if ((body as { status?: unknown }).status === 'created') gaSignUp('google'); // new seller account only: not an admin finishing their profile
        try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage blocked */ }
        setDone({ name: payload.fullName.trim().split(/\s+/)[0] || payload.fullName });
        return;
      }
      if (res.status === 422 && body && body.errors && typeof body.errors === 'object') {
        applyServerErrors(body.errors as FieldErrors);
      } else if (res.status === 401) {
        keepLocked = true;
        saveDraft({ email: initialEmail, step: 2, fullName, mobile, craft: craftRef.current }); // make sure nothing typed is lost
        notify('error', 'Your session ended. Taking you to sign in again.');
        // The draft is already in sessionStorage (written on every edit); a failed redirect unlocks the form.
        Promise.resolve(signIn('google', { callbackUrl: '/sell' })).catch(() => {
          inFlight.current = false; setSubmitting(false); notify('error', RETRY);
        });
      } else if (res.status === 403) {
        notify('error', typeof body?.error === 'string' && body.error ? body.error : 'This account cannot sell on Craftofy.');
      } else if (res.status === 429) {
        notify('error', 'Too many attempts. Please wait a minute and try again.');
      } else {
        notify('error', RETRY);
      }
    } finally {
      if (!keepLocked) { inFlight.current = false; setSubmitting(false); }
    }
  }
  function askConfirm(p: OnboardingInput) { pendingPayload.current = p; setNoticeOpen(true); }
  function confirmNotice() {
    const p = pendingPayload.current; // taken once: a second click in the same tick finds nothing
    pendingPayload.current = null;
    setNoticeOpen(false);
    if (p) void submit(p);
  }
  const cancelNotice = useCallback(() => {
    pendingPayload.current = null;
    setNoticeOpen(false);
    cardRef.current?.querySelector<HTMLElement>('.onboard-finish')?.focus();
  }, []);
  function applyServerErrors(errs: FieldErrors) {
    const clean: FieldErrors = {};
    const loose: string[] = [];
    for (const [k, v] of Object.entries(errs)) {
      if (typeof v !== 'string' || !v) continue;
      // WhatsApp has no field on screen unless that method is chosen, so it needs the banner otherwise.
      const hasHome = STEP1_KEYS.includes(k) || (STEP2_KEYS.includes(k) && (k !== 'whatsapp' || craftRef.current.contactMethods.includes('whatsapp')));
      if (hasHome) clean[k as keyof FieldErrors] = v;
      else loose.push(v); // e.g. `form` or an unknown key: no field to hang it on, so say it at the top
    }
    setServerErrors(clean);
    // One toast: the first field message in page order, else what has no field to hang on.
    const first = [...STEP1_KEYS, ...ORDER].find(k => clean[k as keyof FieldErrors]);
    if (first) notify('error', toastText(clean[first as keyof FieldErrors]!));
    else if (loose.length) notify('error', loose.join(' '));
    if (clean.fullName || clean.mobile) {
      setErrors({ fullName: clean.fullName, mobile: clean.mobile });
      pendingFocus.current = clean.fullName ? 'fullName' : 'mobile';
      setStep(1);
      saveDraft({ email: initialEmail, step: 1, fullName, mobile, craft: craftRef.current }); // not persist(): that would clear the errors just set
    } else if (!Object.keys(clean).length && !loose.length) notify('error', RETRY);
  }
  function next(e: React.FormEvent) {
    e.preventDefault();
    const errs: Errors = { fullName: nameError(fullName), mobile: mobileError(mobile) };
    setErrors(errs);
    if (errs.fullName || errs.mobile) notify('error', (errs.fullName ?? errs.mobile)!);
    if (errs.fullName) { nameRef.current?.scrollIntoView?.({ block: 'center' }); nameRef.current?.focus(); return; }
    if (errs.mobile) { mobileRef.current?.scrollIntoView?.({ block: 'center' }); mobileRef.current?.focus(); return; }
    moved.current = true;
    setStep(2);
    persist({ step: 2 });
  }

  function goBack() { moved.current = true; setStep(1); persist({ step: 1 }); }

  if (done) return <section className="onboard-wrap"><div className="onboard-card"><OnboardingDone name={done.name} postsUrl={postsUrl} postsUrlNew={postsUrlNew} /></div></section>;

  return (
    <section className="onboard-wrap">
      <div className="onboard-card" ref={cardRef}>
        <Stepper step={step} onGoTo={s => { if (s === 1) goBack(); }} />
        {step === 1 ? (
          <form className="admin-form onboard-form" onSubmit={next} noValidate>
            <h1 tabIndex={-1}>Tell us about you</h1>
            <p className="onboard-lead">We took your name and email from Google. Add a mobile number so Craftofy can reach you.</p>
            <label>
              <span className="lbl">Full name</span>
              <input ref={nameRef} name="fullName" required maxLength={100} autoComplete="name" value={fullName} onChange={e => onName(e.target.value)}
                aria-invalid={errors.fullName ? true : undefined} />
            </label>
            <label>
              <span className="lbl">Email address</span>
              <input name="email" type="email" value={initialEmail} readOnly required />
              <small className="onboard-verified"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>Verified by Google</small>
            </label>
            <label>
              <span className="lbl">Mobile number</span>
              <span className="onboard-mobile">
                <span className="onboard-prefix" aria-hidden="true">+91</span>
                <input ref={mobileRef} name="mobile" type="tel" required inputMode="numeric" autoComplete="tel-national" maxLength={14} value={mobile} onChange={e => onMobile(e.target.value)}
                  aria-invalid={errors.mobile ? true : undefined} aria-describedby="hint-mobile" />
              </span>
            </label>
            <p className="onboard-hint" id="hint-mobile">10-digit mobile number. We do not send a code. Customers do not see it unless you choose Phone as a contact method.</p>
            {/* Not ready: it looks disabled (dimmed, announced as unavailable) but still takes the click, which says in a toast what is missing: a button that silently does nothing reads as broken. */}
            <button type="submit" className={`button primary onboard-cta${!fullName.trim() || !mobile.trim() ? ' is-disabled' : ''}`} aria-disabled={!fullName.trim() || !mobile.trim() ? true : undefined}>Continue</button>
          </form>
        ) : (
          <StepCraft value={craft} onChange={onCraft} fullName={fullName} mobile={mobile}
            onBack={goBack} onSubmit={askConfirm} submitting={submitting} serverErrors={serverErrors} onToast={notify} />
        )}
        <DraftNoticeDialog open={noticeOpen} onConfirm={confirmNotice} onCancel={cancelNotice} />
      </div>
      <Toast toast={toast} onClose={closeToast} ms={toast?.kind === 'error' ? ERROR_TOAST_MS : TOAST_MS} />
    </section>
  );
}
