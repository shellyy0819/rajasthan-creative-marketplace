import { Suspense } from 'react';
import type { Metadata, Viewport } from 'next';
import { DM_Sans } from 'next/font/google';
import './globals.css';
import './christmas.css';
import { SITE, siteUrl } from '@/lib/site';
import { JsonLd } from '@/components/JsonLd';
import { organizationJsonLd, websiteJsonLd } from '@/lib/jsonld';
import { isFairOpen } from '@/lib/fair-settings';
import { Header } from '@/components/Header';
import { ChristmasSnow } from '@/components/christmas/ChristmasSnow';
import { Footer } from '@/components/Footer';
import { StoreProvider } from '@/components/StoreProvider';
import { AuthProvider } from '@/components/AuthProvider';
import { QueryProvider } from '@/components/QueryProvider';
import { Analytics } from '@/components/Analytics';
import { LeadTracker } from '@/components/LeadTracker';
import { getLeadKeys } from '@/lib/lead-settings';
import { EngagementPopup } from '@/components/EngagementPopup';
import { getPopupWorkshops } from '@/lib/popup-workshops';
import { hostConfig } from '@/lib/hosts';
import { themeInitScript } from '@/lib/init-scripts';
import { ThemeBanner } from '@/components/theme/ThemeBanner';
import { ThemeHead } from '@/components/theme/ThemeHead';
import { ThemePreviewBar } from '@/components/theme/ThemePreviewBar';
import { getCatalogWording, siteCopy } from '@/lib/catalog-wording';
import { getRenderTheme } from '@/lib/themes/render';

const sans = DM_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], style: ['normal', 'italic'], variable: '--font-sans', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const copy = siteCopy(await getCatalogWording());
  return {
  metadataBase: new URL(siteUrl()),
  title: { default: `${SITE.name} — ${copy.tagline}`, template: `%s | ${SITE.name}` },
  description: copy.description,
  applicationName: SITE.name,
  openGraph: { siteName: SITE.name, locale: SITE.locale, type: 'website' },
  twitter: { card: 'summary_large_image' },
  icons: {
    icon: [{ url: '/icons/favicon.svg', type: 'image/svg+xml' }, { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' }, { url: '/icons/favicon-16.png', sizes: '16x16', type: 'image/png' }],
    apple: [{ url: '/icons/apple-touch-icon-180.png', sizes: '180x180', type: 'image/png' }],
  },
  appleWebApp: {
    capable: true, title: SITE.name, statusBarStyle: 'default',
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 } },
  };
}

export const viewport: Viewport = { themeColor: '#c8553d', colorScheme: 'light dark', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [theme, fairOpen, wording, popupWorkshops, leadKeys] = await Promise.all([getRenderTheme(), isFairOpen(), getCatalogWording(), getPopupWorkshops(), getLeadKeys()]);
  return (
    <html lang="en-IN" data-scroll-behavior="smooth" className={sans.variable} data-festival={theme.preset} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /><ThemeHead preset={theme.preset} css={theme.css} /></head>
      <body>
        {theme.preset === 'christmas' && <ChristmasSnow />}
        <a className="skip-link" href="#main">Skip to content</a>
        <JsonLd data={[organizationJsonLd(siteCopy(wording).description), websiteJsonLd()]} />
        <AuthProvider>
        <QueryProvider>
        <StoreProvider>
        <ThemeBanner text={theme.config.banner} />
        <Header fair={fairOpen} />
        <main id="main">{children}</main>
        <EngagementPopup workshops={popupWorkshops} />
        </StoreProvider>
        </QueryProvider>
        </AuthProvider>
        <Footer />
        {theme.previewing && <ThemePreviewBar />}
        <Suspense fallback={null}><LeadTracker keys={leadKeys} dashboardHost={hostConfig().dashboardHost} /></Suspense>
        <Suspense fallback={null}><Analytics measurementId={process.env.GA_MEASUREMENT_ID} dashboardHost={hostConfig().dashboardHost} /></Suspense>
      </body>
    </html>
  );
}
