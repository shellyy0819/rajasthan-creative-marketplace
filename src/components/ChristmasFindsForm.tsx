'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toast, type ToastState } from './Toast';
import { money } from '@/lib/money';

export type ChristmasFindPick = { id: string; name: string; category: string; pricePaise: number | null };
const MAX = 24;       // the most products that can be picked (MAX_CHRISTMAS_FINDS on the server)
const PAUSE_MS = 250; // how long typing must rest before the search runs

/**
 * Admin settings: the products of the home page's Christmas Finds block and /trending page while the Christmas theme is on.
 * Search the shop by title and category, add products, put them in the order to show them, and save.
 */
export function ChristmasFindsForm({ initial, categories }: { initial: ChristmasFindPick[]; categories: string[] }) {
  const router = useRouter();
  const [chosen, setChosen] = useState(initial);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [results, setResults] = useState<ChristmasFindPick[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState>(null);
  const closeToast = useCallback(() => setToast(null), []);
  const full = chosen.length >= MAX;
  const isChosen = (id: string) => chosen.some(c => c.id === id);

  // Search the public product list once typing has rested; the last search wins.
  useEffect(() => {
    if (!q.trim() && !category) { setResults([]); return; }
    let current = true;
    const timer = setTimeout(async () => {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set('q', q.trim());
      if (category) sp.set('category', category);
      sp.set('limit', '20');
      try {
        const r = await fetch(`/api/products?${sp}`);
        const data = r.ok ? await r.json() : [];
        if (current) setResults(Array.isArray(data) ? data : []);
      } catch { if (current) setResults([]); }
    }, PAUSE_MS);
    return () => { current = false; clearTimeout(timer); };
  }, [q, category]);

  const move = (i: number, by: -1 | 1) => setChosen(list => {
    const next = [...list];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    return next;
  });

  return (
    <div className="admin-grid admin-grid-solo">
      <Toast toast={toast} onClose={closeToast} />
      <section className="settings-card" aria-labelledby="xmas-finds-h">
        <h2 id="xmas-finds-h">Christmas Finds</h2>
        <p className="settings-lead">While the Christmas theme is on, the “Trending now” block on the home page and the Trending page show these products, in this order, as “Christmas Finds”. With none picked they show what is trending as usual.</p>
        {error && <p role="alert" className="admin-error">{error}</p>}
        <label><span className="lbl">Find a product</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Part of the title" />
        </label>
        <label><span className="lbl">Category</span>
          <select value={category} onChange={e => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        {results.length > 0 && (
          <ul className="form-note" aria-label="Search results">
            {results.map(p => (
              <li key={p.id}>
                <span>{p.name} · {p.category} · {money(p.pricePaise)}</span>{' '}
                <button type="button" className="button" aria-label={`Add ${p.name}`} disabled={full || isChosen(p.id)} onClick={() => setChosen(list => [...list, { id: p.id, name: p.name, category: p.category, pricePaise: p.pricePaise }])}>Add</button>
              </li>
            ))}
          </ul>
        )}
        {full && <p className="form-note">You can pick up to {MAX}.</p>}
        <h3>Chosen ({chosen.length})</h3>
        {chosen.length === 0 && <p className="form-note">Nothing picked yet.</p>}
        <ol aria-label="Chosen products">
          {chosen.map((p, i) => (
            <li key={p.id}>
              <span>{p.name} · {p.category} · {money(p.pricePaise)}</span>{' '}
              <button type="button" className="button" aria-label={`Move ${p.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>{' '}
              <button type="button" className="button" aria-label={`Move ${p.name} down`} disabled={i === chosen.length - 1} onClick={() => move(i, 1)}>↓</button>{' '}
              <button type="button" className="button" aria-label={`Remove ${p.name}`} onClick={() => setChosen(list => list.filter(c => c.id !== p.id))}>Remove</button>
            </li>
          ))}
        </ol>
        <div className="admin-actions">
          <button type="button" className="button primary" disabled={busy} aria-busy={busy} onClick={async () => {
            if (busy) return;
            setBusy(true); setError('');
            try {
              const r = await fetch('/api/admin/settings/christmas-finds', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids: chosen.map(c => c.id) }) });
              const data = await r.json().catch(() => null);
              if (!r.ok) { setError((data as { error?: string } | null)?.error ?? 'Something went wrong. Please try again.'); return; }
              setChosen((data as { products: ChristmasFindPick[] }).products);
              router.refresh();
              setToast({ id: Date.now() + Math.random(), kind: 'success', text: 'Christmas Finds saved.' });
            } catch { setError('Network error. Please try again.'); }
            finally { setBusy(false); }
          }}>Save</button>
        </div>
      </section>
    </div>
  );
}
