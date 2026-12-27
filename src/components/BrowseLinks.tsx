import Link from 'next/link';

/** A short list of links to narrower pages ("Scented candles & soaps in Mumbai"), so visitors and search engines can reach them from the broader page. */
export function BrowseLinks({ title, links }: { title: string; links: { href: string; label: string; count: number }[] }) {
  if (links.length === 0) return null;
  return (
    <nav className="browse-links" aria-label={title}>
      <h2>{title}</h2>
      <ul>
        {links.map(l => (
          <li key={l.href}><Link href={l.href}>{l.label}</Link> <span className="muted">({l.count})</span></li>
        ))}
      </ul>
    </nav>
  );
}
