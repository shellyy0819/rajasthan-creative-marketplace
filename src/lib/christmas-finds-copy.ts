// Client-safe (no db imports): the words around the Christmas Finds list on /trending.

const SHOWN_CITIES = 3;

/** The cities of the picks, each once (case and spacing ignored), in order of first appearance; "A", "A & B", "A, B & C", then "A, B, C & more". */
function citiesPhrase(products: readonly { city: string }[]): string {
  const seen = new Set<string>(), names: string[] = [];
  for (const { city } of products) {
    const name = city.trim().replace(/\s+/g, ' ');
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase()); names.push(name);
  }
  if (!names.length) return '';
  if (names.length > SHOWN_CITIES) return `${names.slice(0, SHOWN_CITIES).join(', ')} & more`;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
}

/** The SEO title and description of /trending, and the line under its heading, while Christmas Finds is shown. */
export function christmasFindsCopy(products: readonly { city: string }[]): { cities: string; title: string; description: string; lead: string } {
  const cities = citiesPhrase(products);
  const where = cities ? ` in ${cities}` : '';
  return {
    cities,
    title: `Christmas gifts India online | ${cities ? `Buy in ${cities}` : 'Buy handmade gifts from makers across India'}`,
    description: `Handmade Christmas gifts from independent makers${where}. Buy Christmas gifts online across India.`,
    lead: `Handpicked Christmas gifts from independent makers${where}.`,
  };
}
