import Link from 'next/link';
import { BrandLink } from './BrandLink';
import { CartButton } from './CartButton';
import { AuthButton } from './AuthButton';
import { MobileNav } from './MobileNav';
import { ThemeToggle } from './ThemeToggle';
import { hostConfig } from '@/lib/hosts';

export function Brand() {
  return (
    <BrandLink>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-logo logo-light" src="/logos/horizontal-color.png" alt="Craftofy" width={1600} height={482} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="brand-logo logo-dark" src="/logos/horizontal-dark.png" alt="" width={1600} height={482} />
    </BrandLink>
  );
}

/** `fair` is false while an admin has closed the exhibition: its link is then left out. */
export function Header({ fair = true }: { fair?: boolean }) {
  return (
    <header className="topbar">
      <div className="topbar-start">
        <MobileNav dashboardUrl={hostConfig().dashboardOrigin ?? ''} fair={fair} />
        <Brand />
      </div>
      <div data-nosnippet="" style={{ display: 'contents' }}>{/* keeps the menu words out of the search snippet without changing the layout */}
      <nav aria-label="Primary">
        <Link href="/shop">Shop products</Link>
        <Link href="/workshops">Workshops &amp; pop-ups</Link>
        {fair && <Link href="/fair" className="nav-fair">Fair<span className="nav-fair-spark" aria-hidden="true" /></Link>}
        <AuthButton dashboardUrl={hostConfig().dashboardOrigin ?? ''} />
        {/* <CartButton /> */}
        <ThemeToggle />
      </nav>
      </div>
    </header>
  );
}
