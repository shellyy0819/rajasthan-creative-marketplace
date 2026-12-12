'use client';
import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RemovableChip } from './RemovableChip';
import { Toast, type ToastState } from './Toast';
import { KEY_OK, MAX_KEY_LEN, MAX_LEAD_KEYS } from '@/lib/lead-config';

/** The rule the server applies (parseLeadKeys): a valid key name, not already listed, at most 20. Returns the reason, or '' when the key can be added. */
export function keyProblem(raw: string, keys: readonly string[]): string {
  const key = raw.trim();
  if (!key) return 'Type a key first.';
  if (key.length > MAX_KEY_LEN) return `A key can be up to ${MAX_KEY_LEN} characters.`;
  if (!KEY_OK.test(key)) return `"${key}" is not a valid key. Use letters, digits, _ - . [ ] only, no spaces.`;
  if (keys.includes(key)) return `"${key}" is already tracked.`;
  if (keys.length >= MAX_LEAD_KEYS) return `Track at most ${MAX_LEAD_KEYS} keys.`;
  return '';
}

/** Admin list of the query keys to track: a visit to the site with any of them in its link is saved as a lead, with just those keys. */
export function LeadKeysForm({ initial }: { initial: string[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [keys, setKeys] = useState(initial);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  const closeToast = useCallback(() => setToast(null), []);

  /** Adds what is typed (if anything) and returns the new list, or null when it is not a valid key. */
  const withDraft = (): string[] | null => {
    if (!draft.trim()) return keys;
    const problem = keyProblem(draft, keys);
    if (problem) { setError(problem); return null; }
    return [...keys, draft.trim()];
  };
  const add = () => {
    const problem = keyProblem(draft, keys); // unlike Save, an empty box is an error here: the person pressed Add
    if (problem) { setError(problem); return; }
    setKeys([...keys, draft.trim()]); setDraft(''); setError('');
  };
  const dirty = keys.length !== saved.length || keys.some((k, i) => k !== saved[i]) || draft.trim() !== '';

  return (
    <div className="admin-grid admin-grid-solo">
      <Toast toast={toast} onClose={closeToast} />
      <section className="settings-card" aria-labelledby="lead-keys-h">
        <h2 id="lead-keys-h">Tracked keys</h2>
        <p className="settings-lead">A visit to the home page, or to a product, workshop, city, state, category or trending page, is saved as a lead when its link carries one of these keys, for example <code>?marketing_source=insta&amp;type=friend</code>. Only the listed keys are saved, with whatever value they have.</p>
        <form className="admin-form" onSubmit={async e => {
          e.preventDefault();
          if (busy) return;
          const next = withDraft();
          if (!next) return;
          setBusy(true); setError('');
          try {
            const r = await fetch('/api/admin/settings/leads', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ keys: next }) });
            const data = await r.json().catch(() => null);
            if (!r.ok) { setError((data as { error?: string } | null)?.error ?? 'Something went wrong. Please try again.'); return; }
            const list = (data as { keys: string[] }).keys;
            setSaved(list); setKeys(list); setDraft('');
            router.refresh();
            setToast({ id: Date.now() + Math.random(), kind: 'success', text: 'Tracked keys saved.' });
          } catch { setError('Network error. Please try again.'); }
          finally { setBusy(false); }
        }}>
          {error && <p role="alert" className="admin-error">{error}</p>}
          <div className="admin-row-actions" role="list" aria-label="Tracked keys">
            {keys.length === 0 && <span className="muted">No keys yet: add at least one.</span>}
            {keys.map(k => <span role="listitem" key={k}><RemovableChip label={k} onRemove={() => { setKeys(keys.filter(x => x !== k)); setError(''); }} /></span>)}
          </div>
          <label><span className="lbl">Add a key</span>
            <span className="admin-row-actions">
              <input name="key" value={draft} maxLength={MAX_KEY_LEN} autoComplete="off" spellCheck={false} placeholder="for example campaign" onChange={e => { setDraft(e.target.value); setError(''); }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
              <button type="button" className="button" onClick={add}>Add</button>
            </span>
            <small>The name before the = in a link. Letters, digits and _ - . [ ] only; capitals count (<code>Type</code> and <code>type</code> are different keys).</small>
          </label>
          <div className="admin-actions">
            <button type="submit" className="button primary" disabled={busy || !dirty} aria-busy={busy}>Save</button>
          </div>
        </form>
      </section>
    </div>
  );
}
