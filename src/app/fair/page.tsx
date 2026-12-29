import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { adminGate } from '@/lib/admin-gate';
import { hostConfig } from '@/lib/hosts';
import { settingsFromPreview, PREVIEW_PARAM } from '@/lib/fair-preview';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { FairGame } from '@/components/fair/FairGame';
import { FairPreviewBar } from '@/components/fair/FairPreviewBar';
import { TrackFairView } from '@/components/fair/TrackFairView';
import { JsonLd } from '@/components/JsonLd';
import { diwaliOver } from '@/lib/fair-festival';
import { getFairSettings, isFairOpen } from '@/lib/fair-settings';
import { getFairData } from '@/lib/fair-data';
import { breadcrumbJsonLd, fairJsonLd } from '@/lib/jsonld';
import { money } from '@/lib/money';
import { capitalize, getCatalogWording } from '@/lib/catalog-wording';
import { pageMetadata } from '@/lib/meta';

export const dynamic = 'force-dynamic';

const describe = (products: string) => `Walk through a virtual exhibition of makers' stalls with ${products} to discover. Meet the makers at their counters, watch a craft being made, try on earrings at the mirror and see who else is visiting.`;
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ title: 'Craftofy Fair: a walk-around exhibition', description: describe((await getCatalogWording()).products), path: '/fair', noindex: true }); // an interactive walk-through with no text of its own worth ranking: search engines skip it, always
}

type Props = { searchParams?: Promise<Record<string, string | string[] | undefined>> };

export default async function FairPage({ searchParams }: Props = {}) {
  // An admin's preview (?preview=1): the settings form's unsaved values, with nothing tracked or saved. Anyone else is sent to the plain fair.
  const sp = (await searchParams) ?? {};
  let preview: ReturnType<typeof settingsFromPreview> | null = null;
  if (sp[PREVIEW_PARAM] === '1') {
    if (adminGate(await auth()) !== 'ok') redirect('/fair');
    preview = settingsFromPreview(sp, await getFairSettings());
  }
  const wording = await getCatalogWording();
  const DESCRIPTION = describe(wording.products);
  const crumbs = [{ name: 'Home', path: '/' }, { name: 'Fair', path: '/fair' }];
  const bar = preview && <FairPreviewBar settings={preview} settingsUrl={`${hostConfig().dashboardOrigin ?? ''}/dashboard/settings`} />;
  if (preview ? !preview.enabled : !(await isFairOpen())) {
    // An admin has closed the exhibition: say so plainly. (The page is never indexed: see generateMetadata.)
    return (
      <>
        {!preview && <TrackFairView status="closed" />}
        {bar}
        <Breadcrumbs items={crumbs} />
        <div className="page-head">
          <span className="eyebrow">WALK THE EXHIBITION</span>
          <h1>The Craftofy Fair is closed for now</h1>
          <p>The exhibition is not open at the moment. Please check back soon. In the meantime you can shop {wording.products} from our makers.</p>
          <p><Link className="button primary" href="/shop">Browse the shop</Link></p>
        </div>
      </>
    );
  }
  const [data, mela] = preview ? [await getFairData(preview.source), preview.mela] as const : await Promise.all([getFairData(), getFairSettings().then(s => s.mela)]);
  return (
    <>
      {!preview && <TrackFairView status="open" />}
      {bar}
      <JsonLd data={breadcrumbJsonLd(crumbs)} />
      <JsonLd data={fairJsonLd(DESCRIPTION, `${capitalize(wording.products)} and creative workshops from independent makers in India`)} />
      <Breadcrumbs items={crumbs} />
      <div className="page-head">
        <span className="eyebrow">WALK THE EXHIBITION</span>
        <h1>Craftofy Fair</h1>
        <p>Two rows of stalls and one lane between them. Walk with the arrow keys or click where you want to go, meet the makers, watch them work and shortlist what you love.</p>
      </div>
      {data.source === 'sample' && (
        <p className="fair-sample-note" role="note"><b>This is a game, and a sample exhibition.</b> The makers, stalls, products and prices you see here are made up for the game. They are not real sellers or listings, and nothing can be ordered. To shop from real makers, <Link href="/shop">browse the shop</Link>.</p>
      )}
      <section className="section">
        <FairGame data={data} diyas={!diwaliOver(new Date())} schedule={mela} preview={!!preview} />
      </section>
      <section className="section fair-index" aria-labelledby="fair-index-h">
        <h2 id="fair-index-h">Stalls in the fair</h2>
        <p>{data.source === 'sample' ? 'Prefer a plain list? These are the sample stalls and the made-up products on their counters.' : 'Prefer a plain list? Here is everything on the counters right now.'}</p>
        {data.makers.length === 0 ? <p>No stalls are open yet.</p> : (
          <ul>
            {data.makers.map(m => (
              <li key={m.id}>
                <h3>{m.href ? <Link href={m.href}>{m.name}</Link> : m.name}</h3>
                <p>{m.city} · {m.category}</p>
                <ul>{m.items.map(i => <li key={i.key}>{i.href ? <Link href={i.href}>{i.name}</Link> : i.name}, {money(i.pricePaise)}</li>)}</ul>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
