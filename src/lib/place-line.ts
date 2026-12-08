// Client-safe (no db imports). The venue is free text, so hosts often end it with the city ("Roxanne's, Andheri, Mumbai") and the page then adds the picked city again.

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** The venue without any comma-separated part that is just the city (or state), which the host already wrote and the page adds again; the venue is returned as typed when nothing matches or when removing would leave nothing. `city` may be a label like "Mumbai, Maharashtra". */
export function venueWithoutCity(venue: string, city: string | null | undefined, state?: string | null): string {
  const parts = new Set([...(city ?? '').split(','), state ?? ''].map(norm).filter(Boolean));
  if (!parts.size) return venue;
  const segments = venue.split(',').map(s => s.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const kept = segments.filter(s => !parts.has(norm(s)));
  return kept.length && kept.length < segments.length ? kept.join(', ') : venue;
}

/** "Venue, City" with the city shown once. */
export function placeLine(venue: string | null | undefined, city: string | null | undefined, state?: string | null): string {
  return [venueWithoutCity(venue ?? '', city, state), city ?? ''].map(s => s.trim()).filter(Boolean).join(', ');
}
