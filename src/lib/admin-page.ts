import { notFound, redirect } from 'next/navigation';
import { auth } from '@/auth';
import { adminGate, staffGate } from './admin-gate';
import { requireStaff, type StaffUser } from './authz';
import { homeUrl } from './hosts';

// Call from BOTH the dashboard layout and every dashboard page: layouts and pages render independently,
// so a page must never rely on the layout alone for access control.
export async function requireAdminPage(): Promise<void> {
  const gate = adminGate(await auth());
  if (gate === 'signin') redirect(homeUrl()); // signed out: back to the main page, not a sign-in screen
  if (gate === 'forbidden') notFound();
}

// Admins and sellers. Call from the dashboard layout AND every page (layouts and pages render independently).
export async function requireStaffPage(): Promise<StaffUser> {
  const session = await auth();
  const gate = staffGate(session);
  if (gate === 'signin') redirect(homeUrl()); // signed out: back to the main page, not a sign-in screen
  if (gate === 'forbidden') redirect('/sell'); // a signed-in non-seller is offered onboarding (or a refusal if deactivated), not a 404
  return requireStaff(session);
}
