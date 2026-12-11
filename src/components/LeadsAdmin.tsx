'use client';
import { useState } from 'react';
import { showValue, type AdminLead, type LeadCount } from '@/lib/lead-config';
import './AdminTableControls.css';

const PAGE = 50;
const at = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Every lead from a marketing link, newest first, one column per tracked key, plus how many leads came with each value of a key. */
export function LeadsAdmin({ rows, total, keys, counts }: { rows: AdminLead[]; total: number; keys: string[]; counts: Record<string, LeadCount[]> }) {
  const [shown, setShown] = useState(PAGE);
  const [by, setBy] = useState(keys[0] ?? '');
  // Columns: the tracked keys, then any key an older lead has that is no longer tracked (so removing a key from the list never hides saved data).
  const columns = [...keys, ...[...new Set(rows.flatMap(r => Object.keys(r.params)))].filter(k => !keys.includes(k)).sort()];
  if (!rows.length) return <p className="empty">No leads yet. They appear here when someone opens the site from a link that carries one of the tracked keys.</p>;
  const summary = counts[by] ?? [];

  return (
    <div className="leads-admin">
      <h2 className="repeat-h">Leads by key</h2>
      <div className="admin-row-actions">
        <select aria-label="Group leads by key" className="admin-status-select" value={by} onChange={e => setBy(e.target.value)}>
          {keys.map(k => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table" aria-label={`Leads by ${by}`}>
          <thead><tr><th>{by}</th><th>Leads</th></tr></thead>
          <tbody>
            {summary.length === 0 && <tr><td colSpan={2} className="empty">No lead carries this key yet.</td></tr>}
            {summary.map(c => <tr key={c.value}><td>{c.value || '—'}</td><td>{c.count}</td></tr>)}
          </tbody>
        </table>
      </div>

      <h2 className="repeat-h">All leads</h2>
      <p className="form-note">{total > rows.length ? `The newest ${rows.length} of ${total} leads.` : `${total} ${total === 1 ? 'lead' : 'leads'}.`} Times are India time. One row per visitor, page and set of values each day.</p>
      <div className="admin-table-wrap">
        <table className="admin-table" aria-label="All leads">
          <thead><tr><th>Received</th><th>Page</th>{columns.map(k => <th key={k}>{k}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, shown).map(r => (
              <tr key={r.id}>
                <td>{at(r.createdAt)}</td>
                <td>{r.path}</td>
                {columns.map(k => <td key={k}>{showValue(r.params[k]) || '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown < rows.length && <div className="admin-actions"><button type="button" className="button" onClick={() => setShown(s => s + PAGE)}>Show more</button></div>}
    </div>
  );
}
