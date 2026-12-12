'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

const TABS = [
  { href: '/dashboard/posts', label: 'Artists’ posts' },
  { href: '/dashboard/users', label: 'Users' },
  { href: '/dashboard/requests', label: 'Requests' },
  { href: '/dashboard/listing-requests', label: 'Listing requests' },
  { href: '/dashboard/workshops', label: 'Workshops' },
  { href: '/dashboard/workshop-requests', label: 'Workshop requests' },
  { href: '/dashboard/repeat-requests', label: 'Repeat requests' },
  { href: '/dashboard/workshop-topics', label: 'Workshop topics' },
  { href: '/dashboard/fair-notes', label: 'Fair feedback' },
  { href: '/dashboard/fair-players', label: 'Fair players' },
  { href: '/dashboard/trending', label: 'Trending' },
  { href: '/dashboard/market-trends', label: 'Market trends' },
  { href: '/dashboard/engagement', label: 'Seller engagement' },
  { href: '/dashboard/sourcing-types', label: 'Sourcing types' },
  { href: '/dashboard/theme', label: 'Festive themes' },
  { href: '/dashboard/city-requests', label: 'City requests' },
  { href: '/dashboard/leads', label: 'Leads' },
  { href: '/dashboard/settings', label: 'Settings' },
];

/** Admin dashboard tabs; the current one is highlighted and marked aria-current. A clicked tab lights up at once, before its page has loaded. */
export function AdminTabs() {
  const path = usePathname() ?? '';
  const [clicked, setClicked] = useState<string | null>(null);
  useEffect(() => { setClicked(null); }, [path]); // the page arrived: the real path takes over
  const here = clicked ?? path;
  return (
    <nav className="admin-tabs" aria-label="Dashboard sections">
      {TABS.map(t => <Link key={t.href} href={t.href} onClick={() => setClicked(t.href)} aria-current={here === t.href || here.startsWith(`${t.href}/`) ? 'page' : undefined}>{t.label}</Link>)}
    </nav>
  );
}
