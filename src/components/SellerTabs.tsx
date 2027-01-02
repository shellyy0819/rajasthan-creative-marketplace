import Link from 'next/link';

/** The seller's dashboard tabs. Plain links, so a tab can be shared and works without script. Analysis shows only for a seller the admin switched it on for. */
export function SellerTabs({ current, analysis = false }: { current: 'products' | 'workshops' | 'analysis'; analysis?: boolean }) {
  return (
    <nav className="admin-tabs seller-tabs" aria-label="My dashboard">
      <Link href="/dashboard/posts" aria-current={current === 'products' ? 'page' : undefined}>My Products</Link>
      <Link href="/dashboard/posts?tab=workshops" aria-current={current === 'workshops' ? 'page' : undefined}>My Workshops</Link>
      {analysis && <Link href="/dashboard/analysis" aria-current={current === 'analysis' ? 'page' : undefined}>Analysis</Link>}
    </nav>
  );
}
