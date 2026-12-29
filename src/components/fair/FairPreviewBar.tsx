import Link from 'next/link';
import type { PreviewSettings } from '@/lib/fair-preview';

/** Shown at the top of an admin's /fair preview: what is being previewed, and that nothing in it is saved or tracked. */
/** `settingsUrl` is absolute on the dashboard host when the dashboard has its own subdomain. */
export function FairPreviewBar({ settings, settingsUrl = '/dashboard/settings' }: { settings: PreviewSettings; settingsUrl?: string }) {
  return (
    <p className="fair-preview-bar" role="note">
      <b>Admin preview.</b> Only admins can see this. Nothing you do here is saved or tracked, and other visitors cannot see you.
      {' '}Showing: {settings.enabled ? 'fair open' : 'fair closed'}, {settings.source === 'real' ? 'live sellers' : 'sample makers'}, {settings.mela ? 'Pushkar week on' : 'no Pushkar week'}.
      {' '}<Link href={settingsUrl}>Back to settings</Link>
    </p>
  );
}
