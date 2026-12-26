# Multi-country workshops: design

Date: 2026-11-26. Status: draft, awaiting approval.

## Intent and why

Workshop creation is India-only today: city search is boxed to India, prices are INR paise with no currency, times are India time, phone numbers must be Indian mobiles. Hosts now teach people in other countries. The first real case: an Indian host who lives in Germany runs an online clay modelling workshop for attendees in India and Germany. Today they run registration in a Google Form that asks for full name, email, WhatsApp country code and number, "where are you joining from" (India or Germany), tells attendees to "pay for your country", shows the time as "3:00 PM IST / 10:30 AM CET", and sends the class link once payment is verified. Craftofy should replace that form: one listing, one booking flow, the right price and time for each attendee, the link sent when the host confirms payment.

## Goals

1. A workshop can be in any country, in person or online, with its own time zone and currency.
2. A workshop sells to a list of countries, each with its own price(s), currency and "how to pay" note. The attendee picks their country and sees that price.
3. Bookings capture the attendee's country and WhatsApp number (country code plus number).
4. Times show in the workshop's zone plus the zone of each country sold to plus the viewer's own zone.
5. The host marks a booking paid; Craftofy then emails the attendee the class link (host email as Reply-To, hello.craftofy@gmail.com and the host in CC).
6. Existing workshops, hosts and bookings behave exactly as now (India, INR, IST).

## Non-goals

- Taking payment or verifying it automatically. Payment happens outside Craftofy; the host ticks "paid".
- Currency conversion or one price shown in many currencies.
- Tax (VAT, GST). Not modelled.
- Making products, artists, the fair, cities pages or the rest of the marketplace multi-country. Country pages, country filters in search and a global price sort are out.
- A hand-maintained country table.

## Anti-goals

- Anything that infers the workshop's country, zone or currency from the host being Indian. The host's own country is just a profile fact.
- Any change visible to existing Indian workshops or hosts.
- Exposing the join link anywhere public. It goes only to the attendee of a booking the host marked paid.

## Constraints

- Next.js in this repo has breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing code (AGENTS.md).
- Node 22 for every command. Local DB is `.env.local` (:5434); migrate locally only; the dev server on :3000 is the user's.
- Role gates (seller, admin) stay as they are.
- UI follows the `rang-rajasthan-design` skill: tokens only, site type scale, light and dark.
- Mailer: Resend only sends from the verified domain; SMTP only sends as its own login. The host's address can never be `From`. `Mail` has `replyTo` and `from` but no `cc`.
- Phone numbers, emails and join links are private. Join link stays staff and paid-attendee only.
- Commit messages are plain, no Co-Authored-By.

## Approaches considered

- **A. Per-workshop country, currency, zone, plus per-country prices and attendee country (chosen).** Smallest change that covers the Google Form flow. Trade-off: no cross-currency price sort on listing pages.
- **B. Host-level defaults on top of A.** Host profile stores default country, currency, zone. Small add-on; deferred to after A.
- **C. Full multi-country marketplace.** Country pages, filters, converted prices, country on products and artists. Large and not needed for hosts abroad; rejected.

Payment: **option 1** chosen for payment itself (outside Craftofy), plus the "paid, send link" step the user asked to include. Option 2 as a full verification system was not chosen; only the tick-and-email part is in.

## Decisions (as the user decided them)

- Host is Indian and lives in Germany: nothing is derived from "Indian host". Country, zone, currency are chosen per workshop. Existing data defaults to India, INR, Asia/Kolkata.
- Payment stays outside Craftofy for the first release. Each country price carries its own "how to pay" text.
- Include "host ticks paid, Craftofy emails the class link". The email uses the host's email as Reply-To and CCs hello.craftofy@gmail.com.

## Design

### Data

- `workshops`: add `country` (ISO 3166-1 alpha-2, default `IN`), `timezone` (IANA, default `Asia/Kolkata`), `currency` (ISO 4217, default `INR`, the primary currency). Online workshops still have a country (where the host is, for the default zone).
- `workshop_prices`: add `country` (alpha-2, default `IN`), `currency` (default `INR`), `payInstructions` (text, nullable, short). Existing rows migrate to IN / INR. `amount_paise` is kept as the minor-unit amount (rename not required; document that it is minor units, and use the currency's exponent when formatting, e.g. JPY has none). `workshops.pricePaise` / `type` stay a cache of the lowest paid price in the workshop's primary currency.
- `cities`: add `country` (alpha-2, default `IN`). The unique index on `(osm_type, osm_id)` stays; slug uniqueness must not collide across countries (builder: check `slug` rule for same-named cities).
- `bookings`: add `country` (attendee's, alpha-2, nullable for old rows), `whatsapp` (E.164 string, nullable), `currency` (default `INR`), `paid` state. `totalPaise` stays as minor units in `currency`. New status `PAID` alongside the existing `CONFIRMED_FREE_DEMO` and `DEMO_BOOKING_CREATED`; add `paidAt` and `linkSentAt` timestamps.
- One migration; backfill by defaults; no destructive change.

### Create / edit workshop (host form)

- New fields: Country (select, ISO list), Time zone (select, IANA, pre-filled from the city or country; for countries with several zones, default from the picked city's coordinates), Currency (select from common ISO currencies, pre-filled from country).
- City search takes the chosen country: `searchPlaces` drops the India bounding box and the `countrycode === 'IN'` filter, uses the chosen country instead; the "Rajasthan first" ordering applies only when country is IN. The signed city reference (`city-ref`) carries the country.
- Prices: the existing price-rows editor gains a country, currency and pay-instructions per row. A workshop sells to the set of countries that have at least one price row. Free workshops are unchanged.
- Start time is entered in the workshop's zone and stored as UTC (replace `istToDate` / `istParts` use in this flow with zone-aware helpers; keep `ist.ts` exports working for the rest of the site).
- Host contact phone and WhatsApp accept international numbers (E.164). Validate with a phone library (builder picks; `libphonenumber-js` is the usual choice). The Indian-only rule stays only where a user explicitly picks India.

### Public workshop page and listing

- Times: workshop zone first ("3:00 PM IST"), then each sold-to country's zone ("10:30 AM CET"), then the viewer's zone from the browser. Rendered client-side for the viewer's zone, server-side for the rest, so first paint is correct.
- Price: a country picker in the reserve flow selects the price rows. Listing cards show the price in the workshop's primary currency.
- Money formatting: `money()` takes a currency (and locale), defaults to INR. All 31 call sites keep working through the default; only workshop booking and display paths pass a currency.
- JSON-LD and OG image use the workshop's currency and zone.

### Booking (replaces the Google Form)

- Fields: full name, email, WhatsApp (country code dropdown plus digits-only number, "without country code, spaces, or a leading 0"), "Where are you joining from?" (the countries the workshop sells to), quantity where seats apply.
- The chosen country selects the price rows, currency and pay-instructions; the booking stores country, currency and total. After booking, the attendee sees the pay instructions for their country and "the class link will be sent after the host verifies your payment".
- Seats: unchanged.

### Host booking dashboard

- Each booking row shows attendee country, WhatsApp (tappable wa.me link), total with currency, status.
- A "Mark paid" action sets `PAID`, `paidAt`, and sends the class link email. A "Resend link" action re-sends it. If the workshop has no join link, Mark paid still works and the dashboard says "add a meeting link to send it"; the email is not sent. Marking paid again does not duplicate the email.
- Only the workshop's owner or an admin may do it (existing `ownsWorkshop` rule).

### Class link email

- To: attendee. Cc: hello.craftofy@gmail.com (`DEFAULT_CONTACT_EMAIL`) and the host. Reply-To: the host's email, using the existing `hostEmailFor` (the host's account email, else the workshop's `contactEmail`). From: "Host name via Craftofy" on the saved sender (Resend `from` must be on the verified domain; SMTP uses its own account).
- Body: workshop title, time in the workshop's zone and the attendee's country's zone, the join link, the host's name. Plain text, as `sendMail` does.
- Add `cc` to `Mail` and to both providers (Resend `cc`, nodemailer `cc`). The attendee sees the CC list; that is accepted.
- Failure to send leaves the booking `PAID` with `linkSentAt` empty and tells the host so they can retry.

## Test and rollout notes

- Vitest as in the repo, Node 22. Cover: migration defaults, zone-aware time round trip (a Berlin host entering 10:30 shows 3:00 PM IST), money formatting for INR/EUR/JPY, phone validation for IN and DE numbers, city search for a non-India country, booking picks the right price, mark paid sends one email with correct To/Cc/Reply-To and not twice, existing India workshop renders identically.
- Preview on the local DB first; production Neon migration only on the user's say-so.

## Calls made after the builder check (the author's, not the user's)

1. **Who gets the class link:** the booking's verified account email, never the typed form email (`booking-notify.ts` already treats the form email as unverified). The booking form says "the link goes to your account email". The host's copy is a CC, as today they already see the booking.
2. **Several price rows in one country:** the booking form gets a plan picker (Per session, Monthly, ...) limited to the attendee's country, defaulting to the cheapest. Total = chosen plan amount x quantity where seats apply; stored with its currency.
3. **Classes and seatless workshops:** the existing gate stays. `createBooking` still rejects `kind = class` and `seats = null`. The online clay workshop is a workshop with seats; the host sets seats. No gate change in this release.
4. **Primary currency:** derived, not chosen. Within one workshop, each country has exactly one currency (validated). `workshops.currency` is the currency of the price row for the workshop's own country, else the first row. `pricePaise` and `type` cache the lowest paid row in that currency. A workshop with no price rows is free.
5. **Payment and seats:** unpaid bookings hold seats as they do today. Add "Mark unpaid" (undo) on the dashboard; no cancel or expiry in this release.
6. **Time handling:** zone-aware throughout for non-India workshops (`isCurrent`, date grouping, `date`/`time` display strings, booking mail `when()`). India workshops render identically; a test pins that.
7. **Cities:** a non-India city appears in city lists, filters and pages only while it has a live listing (the existing rule), labelled with its country. No new flag on existing queries.
8. **Phone scope:** international numbers for workshop contact phone, workshop WhatsApp and booking WhatsApp. Seller onboarding and profile phones keep the Indian rule.

## Left to the builder

- Exact UI for the zone and currency selects, and how the country-code dropdown looks.
- Phone library choice, and the list of "common" currencies.
- How to pick a default zone for multi-zone countries.
- Slug scheme for same-named cities in different countries.
- Whether `amount_paise` is renamed or only documented.
- Order of work; suggested: schema and money/time helpers, then host form, then booking, then dashboard and email.
