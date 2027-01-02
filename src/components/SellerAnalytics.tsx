import { changeOf, fmtDay, fmtInt, fmtRate, fmtSeconds, rateChangeOf, type Change } from '@/lib/analytics-format';
import type { AnalyticsReport, ListingStat, Totals } from '@/lib/seller-analytics';
import { AnalyticsTrend } from './AnalyticsTrend';
import './SellerAnalytics.css';

const CHANNEL_NAMES: Record<string, string> = { call: 'Call', whatsapp: 'WhatsApp', email: 'Email', instagram: 'Instagram', youtube: 'YouTube', website: 'Website', copy: 'Copied' };
const channelName = (m: string) => CHANNEL_NAMES[m] ?? m;

const Chg = ({ c }: { c: Change }) => <b className={`an-${c.tone}`}>{c.text}</b>;

function Kpi({ label, value, change, def }: { label: string; value: string; change: React.ReactNode; def: string }) {
  return (
    <div className="an-kpi">
      <div className="an-lbl">{label}</div>
      <div className="an-big">{value}</div>
      <div className="an-chg">{change}</div>
      <div className="an-def">{def}</div>
    </div>
  );
}

function Notes() {
  return (
    <details className="an-notes">
      <summary>How the numbers are worked out</summary>
      <ul>
        <li>Visitors are visitor-days: the visitor id changes every day, so one person on two days counts twice. Contact clicks and the per-listing contacts count the same way, so a listing row can add up to more than the headline total.</li>
        <li>A contact click is any tap on a contact button (call, WhatsApp, email, Instagram, YouTube, website or copy).</li>
        <li>Likes are for products only. Workshops cannot be liked and have no time on page.</li>
        <li>Each window is the last N UTC days including today (7, 30, 90 or 365).</li>
        <li>The change on the period before is shown only once the seller has two periods of history; until then the page says when it starts.</li>
        <li>Nothing about purchases is tracked, so there are no order or revenue figures.</li>
      </ul>
    </details>
  );
}

function BestCard({ best }: { best: NonNullable<AnalyticsReport['best']> }) {
  const isWorkshop = best.kind === 'workshop';
  const stats: [string, number][] = [['Visitors', best.visitors], ['Contact clicks', best.contacts]];
  if (best.likes !== null) stats.push(['Likes', best.likes]);
  return (
    <section className="an-card an-best" aria-labelledby="an-best-h">
      <div className="eyebrow">LAST {best.windowDays} DAYS</div>
      <h2 id="an-best-h">{isWorkshop ? 'Best workshop this week' : 'Best product this week'}</h2>
      <p className="an-best-name">{best.name}</p>
      <p className="an-note">{isWorkshop ? 'Workshop' : 'Product'}</p>
      <div className="an-best-stats">
        {stats.map(([label, n]) => <div key={label}><b>{fmtInt(n)}</b><span>{label}</span></div>)}
      </div>
    </section>
  );
}

function Channels({ channels }: { channels: AnalyticsReport['channels'] }) {
  const max = Math.max(1, ...channels.map(c => c.clicks));
  const total = channels.reduce((a, c) => a + c.clicks, 0);
  return (
    <section className="an-card" aria-labelledby="an-channels-h">
      <h2 id="an-channels-h">How buyers get in touch</h2>
      <p className="an-note">Contact clicks by channel, for the period picked.</p>
      {channels.length === 0
        ? <p className="an-empty-line">No contact clicks in this period yet.</p>
        : (
          <ul className="an-channels">
            {channels.map(c => (
              <li key={c.method}>
                <span className="an-ch-name">{channelName(c.method)}</span>
                <span className="an-track" aria-hidden="true"><span className="an-fill" style={{ width: `${(c.clicks / max) * 100}%` }} /></span>
                <span className="an-ch-n">{`${fmtInt(c.clicks)} · ${Math.round((c.clicks / total) * 100)}%`}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}

function Listings({ listings, withChange }: { listings: ListingStat[]; withChange: boolean }) {
  return (
    <section className="an-card an-listings" aria-labelledby="an-listings-h">
      <h2 id="an-listings-h">Listing performance</h2>
      <p className="an-note">For the period picked, most contact clicks first.</p>
      {listings.length === 0
        ? <p className="an-empty-line">No listings to show yet.</p>
        : (
          // The roles repeat what the elements already mean on purpose: on a phone the CSS turns each row into a block (see SellerAnalytics.css) and
          // some browsers then stop treating the table as a table. data-label is the cell's name on a phone, where the header row is hidden.
          <div className="an-table-wrap">
            <table aria-label="Listing performance" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Listing</th>
                  <th scope="col" role="columnheader">Visitors</th>
                  {withChange && <th scope="col" role="columnheader">Change</th>}
                  <th scope="col" role="columnheader">Contacts</th>
                  <th scope="col" role="columnheader">Likes</th>
                  <th scope="col" role="columnheader">Time on page</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {listings.map(l => (
                  <tr key={`${l.kind}-${l.id}`} role="row">
                    <td role="cell"><span className="an-row-name">{l.name}</span><span className="an-kind">{l.kind === 'workshop' ? 'Workshop' : 'Product'}</span></td>
                    <td role="cell" data-label="Visitors">{fmtInt(l.visitors)}</td>
                    {withChange && <td role="cell" data-label="Change">{l.visitorsPrev === null ? '—' : <Chg c={changeOf(l.visitors, l.visitorsPrev)} />}</td>}
                    <td role="cell" data-label="Contacts">{fmtInt(l.contacts)}</td>
                    <td role="cell" data-label="Likes">{l.likes === null ? '—' : fmtInt(l.likes)}</td>
                    <td role="cell" data-label="Time on page">{fmtSeconds(l.avgSeconds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

/**
 * The Analysis tab's body: figures, trend, best listing, channels and the per-listing table for one report. Purely presentational: the page fetches the
 * report and puts <AnalyticsPeriodSelect> in the tab row. `preview` is the admin's read-only view and adds the notes on how the numbers are worked out.
 */
export function SellerAnalytics({ data, preview }: { data: AnalyticsReport; preview: boolean }) {
  const status = data.periods.find(p => p.key === data.period);
  if (!data.period || !status || !data.current) {
    const weekly = data.periods[0]?.unlocksOn;
    return (
      <div className="an">
        <section className="an-card an-waiting" aria-labelledby="an-wait-h">
          <h2 id="an-wait-h">Not enough history yet</h2>
          <p>
            {weekly
              ? `Your first weekly figures unlock on ${fmtDay(weekly)}, once your listings have had 7 days of visits.`
              : 'Your figures appear here once your listings have had 7 days of visits.'}
          </p>
        </section>
        {preview && <Notes />}
      </div>
    );
  }

  const cur: Totals = data.current;
  const prev = status.showChange ? data.previous : null;
  const vs = `vs the ${status.days} days before`;
  const noChange = status.changeFrom ? `Comparison from ${fmtDay(status.changeFrom)}` : 'No comparison yet';
  const workshopsOnly = data.listings.length > 0 && data.listings.every(l => l.kind === 'workshop'); // likes are product-only: a 0 would be made up
  const change = (c: Change | null) => (c ? <><Chg c={c} /> {vs}</> : null);

  return (
    <div className="an">
      <div className="an-kpis" role="group" aria-label={`Key figures, last ${status.days} days`}>
        <Kpi label="Visitors" value={fmtInt(cur.visitors)} change={change(prev && changeOf(cur.visitors, prev.visitors))} def="Visitors on your product and workshop pages, counted once a day each." />
        <Kpi label="Contact clicks" value={fmtInt(cur.contacts)} change={change(prev && changeOf(cur.contacts, prev.contacts))} def="Taps on any of your contact buttons." />
        <Kpi label="Contact rate" value={fmtRate(cur.contactRate)} change={change(prev && rateChangeOf(cur.contactRate, prev.contactRate))} def="Contact clicks per 100 visitors." />
        {workshopsOnly
          ? <Kpi label="Likes" value="—" change={null} def="Workshops cannot be liked." />
          : <Kpi label="Likes" value={fmtInt(cur.likes)} change={change(prev && changeOf(cur.likes, prev.likes))} def="Hearts buyers tapped on your products." />}
      </div>

      {!prev && <p className="an-note an-compare-from">{noChange}</p>}

      <section className="an-card" aria-labelledby="an-trend-h">
        <AnalyticsTrend series={data.series} days={status.days} showChange={status.showChange} />
      </section>

      <div className="an-two">
        {data.best && <BestCard best={data.best} />}
        <Channels channels={data.channels} />
      </div>

      <Listings listings={data.listings} withChange={status.showChange} />

      {preview && <Notes />}
    </div>
  );
}
