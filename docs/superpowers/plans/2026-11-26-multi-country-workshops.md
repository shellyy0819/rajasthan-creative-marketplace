# Multi-country workshops Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A workshop can be in any country with its own time zone, per-country prices and currencies; attendees book with their country and WhatsApp number; the host marks a booking paid and Craftofy emails the class link.

**Architecture:** Add `country`, `timezone`, `currency` to workshops, `country`/`currency`/`payInstructions` to price rows, attendee `country`/`whatsapp`/`currency`/`paidAt`/`linkSentAt`/`priceLabel` to bookings, `country` to cities. Pure helpers (`locale`, `zone-time`, `phone-intl`) carry the formatting; `money()` and the India time helpers keep their defaults so existing code and India workshops are unchanged. The class-link email goes through the existing mailer with a new `cc`.

**Tech Stack:** Next.js (breaking-change version: read `node_modules/next/dist/docs/` first), Drizzle + Postgres, Vitest, `libphonenumber-js`, `countries-and-timezones`.

**Spec:** `docs/superpowers/specs/2026-11-26-multi-country-workshops-design.md` (read its "Calls made after the builder check" section too).

## Global Constraints

- Run every command on Node 22 (shell default is 18): `nvm use 22` first. Tests: `npx vitest run <file>`.
- Work on a new branch off `main` (e.g. `feat/multi-country-workshops`), in a worktree. The current tree has unrelated uncommitted fair/workshop-card changes: never `git add -A`; add only files this plan names.
- Migrate the local DB (`.env.local`, :5434) only. Never run a migration against `.env.backend` (production Neon). The dev server on :3000 is the user's: do not start or stop it.
- Commit messages are plain: no Co-Authored-By or other attribution lines.
- UI follows the `rang-rajasthan-design` skill: tokens only, site type scale, light and dark.
- Defaults for everything existing: country `IN`, currency `INR`, time zone `Asia/Kolkata`. An India workshop must render and book exactly as today.
- `amountPaise` / `totalPaise` keep their names; they now mean minor units of the row's or booking's currency (JPY has none).
- The join link is private: it only ever goes by email to the account email of a booking the host marked paid. Never into a public mapper.
- Role gates stay. Booking dashboard actions: workshop owner or admin only (`ownsWorkshop` in `src/lib/seller-workshops.ts`).
- Email: `From` is the saved sender (display name "Host name via Craftofy"), never the host's address; `Reply-To` host; `Cc` `DEFAULT_CONTACT_EMAIL` (`src/lib/site.ts`) and the host.

## Review Focus

1. A Berlin workshop at 10:30 across a daylight-saving change shows the right IST and CET times (tested with a date after the EU switch and before India's, which has none).
2. A zero-decimal currency (JPY) and a three-decimal one (KWD) format and parse correctly; typing "12" euros stores 1200.
3. An attendee posting a country the workshop does not sell to, or a plan label that is not in that country's rows, is rejected with 400/409, not priced at the wrong row.
4. Double-clicking "Mark paid" (two concurrent requests) sends exactly one email; a workshop with no join link marks paid and sends nothing, then "Resend link" works after the link is added.
5. An old booking client that sends no country, WhatsApp or plan still books an India workshop as before; and a name with a newline cannot inject mail headers.

---

### Task 1: Schema and migration

**Files:**
- Modify: `src/db/schema.ts` (workshops ~152, workshopPrices ~218, bookings ~257, cities ~10)
- Create: `drizzle/0039_*.sql` via `npm run db:generate`
- Test: `tests/multi-country-schema.test.ts` (follow the pattern in `tests/workshop-listings-schema.test.ts`)

**Interfaces:**
- Produces columns: `workshops.country text not null default 'IN'`, `workshops.timezone text not null default 'Asia/Kolkata'`, `workshops.currency text not null default 'INR'`; `workshop_prices.country text not null default 'IN'`, `.currency text not null default 'INR'`, `.pay_instructions text`; `bookings.country text`, `.whatsapp text`, `.currency text not null default 'INR'`, `.price_label text`, `.paid_at timestamptz`, `.link_sent_at timestamptz`; `cities.country text not null default 'IN'`.

- [ ] **Step 1: Write the failing test** `inserting a workshop without the new columns gives IN, Asia/Kolkata, INR`, and `a price row defaults to IN and INR`, `a booking defaults currency INR with null country and null paidAt`.
- [ ] **Step 2: Run it** `npx vitest run tests/multi-country-schema.test.ts`. Expected: FAIL (columns missing).
- [ ] **Step 3: Add the columns to the Drizzle tables, run `npm run db:generate`, and read the SQL: it must only add columns with defaults (no drops).** Then `npm run db:migrate` against the local DB.
- [ ] **Step 4: Run the test.** Expected: PASS.
- [ ] **Step 5: Commit** `git add src/db/schema.ts drizzle tests/multi-country-schema.test.ts` and commit "Multi-country workshops: schema columns with India defaults".

### Task 2: Locale, money and zone-time helpers

**Files:**
- Create: `src/lib/locale.ts`, `src/lib/zone-time.ts`
- Modify: `src/lib/money.ts`, `package.json` (add `countries-and-timezones`)
- Test: `tests/locale.test.ts`, `tests/zone-time.test.ts`, `tests/money.test.ts` (extend if it exists)

**Interfaces:**
- Produces (`locale.ts`, pure, no server imports):
  - `COUNTRY_CODES: string[]` (ISO alpha-2), `countryName(code: string): string` (via `Intl.DisplayNames`)
  - `COMMON_CURRENCIES: string[]` (INR, EUR, USD, GBP, AED, AUD, CAD, SGD, CHF, JPY, ...), `currencyForCountry(code: string): string` (small map, falls back to `'USD'`)
  - `zonesForCountry(code: string): string[]` (IANA ids, from `countries-and-timezones`), `defaultZoneForCountry(code: string): string`
  - `currencyExponent(currency: string): number` (from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`)
  - `toMinor(major: number, currency: string): number`, `fromMinor(minor: number, currency: string): number`
- Produces (`zone-time.ts`, pure): `zoneParts(d: Date, tz: string): { date: string; time: string }`, `zonedToDate(date: string, time: string, tz: string): Date`, `formatInZone(d: Date, tz: string): string` (e.g. `3:00 PM IST`), `formatInZones(d: Date, zones: string[]): string[]`.
- Produces (`money.ts`): `money(minor: number | null | undefined, currency = 'INR'): string`. INR output unchanged (`en-IN`, no decimals); other currencies use `Intl.NumberFormat('en', { style: 'currency', currency })` with the currency's own exponent.

- [ ] **Step 1: Write failing tests:** `zonedToDate('2026-12-06','10:30','Europe/Berlin')` equals `new Date('2026-12-06T09:30:00Z')`; `formatInZone` of that date in `Asia/Kolkata` is `3:00 PM IST`; `zoneParts` round-trips `zonedToDate` for a Berlin date either side of the 2026-10-25 DST end; `money(150000)` still equals the current INR string; `money(1200,'EUR')` is `€12.00`; `money(1200,'JPY')` is `¥1,200`; `toMinor(12,'EUR')` is 1200, `toMinor(12,'JPY')` is 12, `toMinor(1.5,'KWD')` is 1500; `defaultZoneForCountry('DE')` is `Europe/Berlin`; `currencyForCountry('DE')` is `EUR`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the signatures above.** `zonedToDate`: find the UTC instant whose `zoneParts` equals the input (offset from `Intl.DateTimeFormat` parts, iterate once to settle DST edges); keep `src/lib/ist.ts` untouched.
- [ ] **Step 4: Run the tests.** Expected: PASS; also `npx vitest run tests/` money-related existing tests still pass.
- [ ] **Step 5: Commit** the named files, "Multi-country workshops: locale, money and zone-time helpers".

### Task 3: International phone numbers

**Files:**
- Create: `src/lib/phone-intl.ts`
- Modify: `package.json` (add `libphonenumber-js`)
- Test: `tests/phone-intl.test.ts`

**Interfaces:**
- Produces: `normalizeIntlPhone(input: string, defaultCountry?: string): string | undefined` (E.164 or undefined), `CALLING_CODES: { country: string; code: string }[]` (for the country-code dropdown, `+91` etc., sorted by country name), `PHONE_INTL_HINT: string`.

- [ ] **Step 1: Failing tests:** `'9989898999'` with default `IN` gives `+919989898999`; `'+49 151 23456789'` gives `+4915123456789`; `'0151 23456789'` with default `DE` gives `+4915123456789`; `'12345'` gives undefined; `CALLING_CODES` includes `{country:'DE', code:'+49'}`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement with `parsePhoneNumberFromString` and `getCountries`/`getCountryCallingCode`.** `src/lib/phone.ts` stays as is (seller onboarding keeps the Indian rule).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: international phone numbers".

### Task 4: Mailer cc

**Files:**
- Modify: `src/lib/mailer.ts`
- Test: `tests/mailer-cc.test.ts` (pattern: `tests/mailer-smtp.test.ts` and `tests/mailer-attachments.test.ts`)

**Interfaces:**
- Produces: `Mail` gains `cc?: string | string[]`; Resend body sends `cc` as an array; nodemailer `sendMail` gets `cc`.

- [ ] **Step 1: Failing tests:** with a mocked `fetch`, `sendMail({to:'a@x.com', cc:['b@x.com','c@x.com'], ...})` posts a JSON body whose `cc` equals `['b@x.com','c@x.com']`; with mocked nodemailer, the SMTP path passes `cc`; no `cc` key when not given.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Add `cc` to the `Mail` type and both senders**, conditional spread like `replyTo`.
- [ ] **Step 4: Run** the new file and `tests/mailer-*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: mailer supports cc".

### Task 5: Listing validation, persistence and mapping

**Files:**
- Modify: `src/lib/workshop-listing.ts`, `src/lib/types.ts`, `src/db/mappers.ts` (`toWorkshop` ~132, `toWorkshopRow` ~165, `withPrices`), `src/lib/admin.ts` (`createWorkshop` 270, `updateWorkshop` 291, price insert/replace), `src/lib/seller-workshops.ts` and `src/lib/seller-draft.ts` if they build listing fields, `src/lib/workshop-requests.ts` (request carries the new fields to the listing)
- Test: `tests/workshop-listing.test.ts` (extend), `tests/multi-country-listing.test.ts`

**Interfaces:**
- Consumes: `zonedToDate`, `zoneParts`, `defaultZoneForCountry`, `currencyForCountry` (Task 2); `normalizeIntlPhone` (Task 3).
- Produces:
  - `PriceRow = { label: string; amountPaise: number; sessions: number | null; country: string; currency: string; payInstructions: string | null }` (country defaults `'IN'`, currency `'INR'` when absent).
  - `ListingFields` gains `country: string; timezone: string; currency: string`. `parseListingFields` validates: `country` is in `COUNTRY_CODES`; `timezone` is a value of `Intl.supportedValuesOf('timeZone')`; each country in `prices` has exactly one currency (else `bad('prices: one currency per country.')`); `payInstructions` up to 300 chars; whatsapp via `normalizeIntlPhone` (an unprefixed 10-digit Indian number still becomes `+91…` when country is `IN`).
  - `workshops.currency` is derived: the currency of the price row whose country equals the workshop's `country`, else the first row's, else `INR`. `priceCache(rows, primaryCurrency)` caches the lowest paid row in that currency; no rows means FREE.
  - `Workshop` gains `country`, `timezone`, `currency`; `Workshop.date`/`time` are `zoneParts(startsAt, timezone)`; `isCurrent`/`lastDay`/`isLiveToday` take an optional `timezone` on `Dated` (default `Asia/Kolkata`) and use `zoneParts(now, tz)`. All callers that pass `istParts(startsAt).date` (admin.ts:244, orders.ts:72, trending-workshops.ts:43, workshop-requests.ts:163) pass the row's zone instead.
  - `toWorkshopRow` builds `startsAt` with `zonedToDate(w.date, w.time, w.timezone)`.

- [ ] **Step 1: Failing tests:** `defaults: a listing with no new fields parses to IN/Asia/Kolkata/INR with INR prices`; `rejects two currencies for one country`; `rejects an unknown timezone and an unknown country`; `derives the primary currency from the home-country row, else the first row`; `a Berlin workshop saved at 10:30 on 2026-12-06 reads back date 2026-12-06 time 10:30 and startsAt 09:30Z`; `isCurrent for a Berlin event ending today stays true at 23:00 Berlin even when it is already tomorrow in India`; `an existing India fixture maps to the same Workshop as before` (compare against the current snapshot in `tests/workshop-public.test.tsx` fixtures); `whatsapp +49 151 23456789 is stored as +4915123456789`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** per the Interfaces above in the listed files; thread `country`/`timezone`/`currency` and price row fields through insert, replace-prices and both mappers. Public mappers expose `payInstructions` only as part of `prices` (it is meant to be shown after booking; it contains no secret).
- [ ] **Step 4: Run** `npx vitest run tests/workshop-listing.test.ts tests/multi-country-listing.test.ts tests/workshop-listings-admin.test.ts tests/workshop-public.test.tsx tests/seller-workshops.test.ts`. Expected: PASS, nothing else red.
- [ ] **Step 5: Commit** "Multi-country workshops: listing fields, per-country prices, zone-aware times".

### Task 6: City search by country

**Files:**
- Modify: `src/lib/places.ts` (`INDIA_BBOX`, `searchPhoton`, the `countrycode !== 'IN'` check ~99, Rajasthan ordering ~114), `src/lib/city-ref.ts` (`CityPick` gains `country`), `src/lib/cities.ts` (`upsertCity` stores `country`; slug unique across same names in different countries by appending the country code when a non-India city's slug already exists), `src/app/api/places/route.ts` (reads `?country=`), `src/lib/city-label.ts`
- Test: `tests/places.test.ts`, `tests/places-api.test.ts` (extend), `tests/cities-country.test.ts`

**Interfaces:**
- Produces: `searchPlaces(q, fetchImpl, opts)` where `opts` gains `country?: string` (default `'IN'`; when set to another code, no bounding box and `countrycode` must equal it; Rajasthan-first ordering only for `IN`). `Place.country: string`; `signCityRef`/`verifyCityRef` carry `country` (default `'IN'` for refs signed before this change). `cityLabel` appends the country name for non-IN cities.
- The extra-areas list applies only when `country === 'IN'`.

- [ ] **Step 1: Failing tests:** with a mocked Photon response containing a Berlin result (`countrycode: 'DE'`), `searchPlaces('berlin', f, { cityOnly: true, country: 'DE' })` returns it with `country: 'DE'` and the request URL has no `bbox`; with `country` omitted the same response is filtered out; the API route passes `?country=DE` through; a ref signed without a country verifies as `IN`; two same-named cities in different countries get different slugs.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Run** the three files plus `tests/city-ref*.test.ts`, `tests/cities*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: city search by country".

### Task 7: Host form

**Files:**
- Modify: `src/components/HostWorkshopButton.tsx`, `src/components/HostWorkshopStepper.css`, `src/components/CityInput.tsx` (takes `country`), `src/lib/host-draft.ts` and `src/lib/workshop-requests-shared.ts` if they hold the field list, the price-rows editor wherever `prices` is edited (find with `grep -rn "amountPaise" src/components`)
- Create: `src/components/CountryFields.tsx` (country, time zone, currency selects), `src/components/CallingCodeSelect.tsx`
- Test: `tests/host-workshop-multicountry.test.tsx` (pattern: `tests/host-workshop-stepper.test.tsx`)

**Interfaces:**
- Consumes: `COUNTRY_CODES`, `countryName`, `zonesForCountry`, `defaultZoneForCountry`, `currencyForCountry`, `COMMON_CURRENCIES`, `toMinor` (Task 2); `CALLING_CODES` (Task 3).
- Produces: `CountryFields` props `{ country: string; timezone: string; currency: string; onChange(next: { country: string; timezone: string; currency: string }): void }`; changing the country resets timezone and currency to that country's defaults. Each price row editor gains Country, Currency (locked to the country's chosen currency once another row of that country exists) and "How to pay" text; amounts are typed in major units and sent as `toMinor`.

- [ ] **Step 1: Failing tests:** `picking Germany fills Europe/Berlin and EUR`; `the city field searches the chosen country` (the fetch URL has `country=DE`); `typing 12 in a EUR price row submits amountPaise 1200`; `a price row for Germany shows a How to pay box`; `the default form for an unchanged India host submits IN, Asia/Kolkata, INR`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement the components and wire them into the stepper;** reuse existing control sizing and tokens (see `rang-rajasthan-design` skill) and the existing field-error mapping in `src/lib/field-errors.ts` (add friendly names for `country`, `timezone`, `currency`).
- [ ] **Step 4: Run** the new test and `tests/host-workshop-*.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: host form country, zone, currency and per-country prices".

### Task 8: Public pages: times and prices

**Files:**
- Modify: `src/components/WorkshopDetail.tsx`, `src/components/WorkshopCard.tsx`, `src/lib/jsonld.ts`, `src/app/workshops/[slug]/opengraph-image.tsx`, `src/lib/format.ts` if it formats workshop dates, `src/lib/types.ts` (`Workshop.sellsTo: string[]` derived from price rows in `toWorkshop`)
- Create: `src/components/WorkshopTimes.tsx`
- Test: `tests/workshop-times.test.tsx`, extend `tests/workshop-public.test.tsx`

**Interfaces:**
- Consumes: `formatInZones` (Task 2), `money(minor, currency)`.
- Produces: `WorkshopTimes` props `{ startsAt: string; timezone: string; sellsTo: string[] }`: renders the workshop's zone first, then each sold-to country's default zone (deduplicated by zone), then "Your time" in the viewer's zone after hydration (server render has no viewer line, so there is no mismatch). Cards show `From {money(pricePaise, currency)}`. JSON-LD `priceCurrency` and `startDate` use the workshop's currency and offset.

- [ ] **Step 1: Failing tests:** `a Berlin workshop selling to IN and DE shows "10:30 AM CET" then "3:00 PM IST"` (dedupes zones); `no sold-to countries shows one zone`; `an India workshop's detail output is byte-identical to the stored snapshot`; `JSON-LD priceCurrency is EUR for a EUR workshop`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the new file, `tests/workshop-public.test.tsx`, `tests/workshop-card-*.test.tsx`, `tests/jsonld*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: times in each country's zone, prices in their currency".

### Task 9: Booking with country, plan and WhatsApp

**Files:**
- Modify: `src/lib/orders.ts` (`createBooking`), `src/db/mappers.ts` (`toBooking`), `src/lib/types.ts` (`Booking` gains `country`, `whatsapp`, `currency`, `priceLabel`, `paidAt`, `linkSentAt` as optional strings), `src/lib/booking-notify.ts` (`totalText` uses the booking's currency; host mail shows country and WhatsApp), `src/components/BookingDialog.tsx`, `src/components/StoreProvider.tsx` if it holds booking state, `src/app/api/bookings/route.ts`
- Test: `tests/booking-multicountry.test.ts`, extend `tests/booking-dialog-prefill.test.tsx`

**Interfaces:**
- Consumes: `normalizeIntlPhone`, `money(minor, currency)`.
- Produces: `createBooking(input, userEmail)` accepts `{ workshopId, quantity, attendeeName, email, country?, whatsapp?, plan? }`. Rules: the rows for the booked country are the workshop's price rows with that `country`; if the workshop is FREE, country and plan are ignored; if `country` is missing and all rows belong to one country, use it; if it is missing and rows span several countries, 400 `Choose the country you are joining from.`; a country with no rows is 409 `This workshop is not sold in that country.`; `plan` is a row `label` (default: the cheapest row of that country; an unknown label is 409). Stored: `totalPaise = amount x quantity`, `currency`, `country`, `priceLabel`, `whatsapp` (E.164, default country from the booking country), status unchanged (`DEMO_BOOKING_CREATED` / `CONFIRMED_FREE_DEMO`). `BookingDialog` shows the country picker (only the sold-to countries), the plan picker for that country, a calling-code select plus digits-only number ("Digits only, without country code, spaces, or a leading 0."), the price in that currency, and after submit that country's `payInstructions` and "The class link goes to your account email after the host verifies your payment."

- [ ] **Step 1: Failing tests:** `an old client with no country books an India workshop exactly as before` (total, status, currency INR); `DE attendee gets the EUR row total`; `unsold country rejected 409`; `unknown plan rejected 409`; `missing country with rows in two countries rejected 400`; `whatsapp 151 23456789 with DE becomes +4915123456789`; `a free workshop ignores country`; dialog test: `choosing Germany shows the euro price and the how-to-pay text after booking`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Load price rows inside the existing transaction (same `for('update')` lock).
- [ ] **Step 4: Run** the new tests plus `tests/booking-*.test.tsx`, `tests/workshop-bookings.test.tsx`, `tests/pg-concurrency.test.ts` if the local DB is up. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: bookings take the attendee's country, plan and WhatsApp".

### Task 10: Mark paid and the class-link email

**Files:**
- Create: `src/lib/booking-payment.ts`, `src/lib/class-link-mail.ts`, `src/app/api/bookings/[id]/paid/route.ts`, `src/app/api/bookings/[id]/send-link/route.ts`
- Modify: `src/lib/workshop-bookings.ts` (`BOOKING_STATUS_LABEL` adds `PAID: 'Paid'`), `src/app/dashboard/workshops/[id]/bookings/page.tsx` and its client component (country, tappable `https://wa.me/<digits>` WhatsApp, total with currency, Mark paid / Mark unpaid / Resend link buttons), `src/lib/field-errors.ts` if needed
- Test: `tests/booking-payment.test.ts`, `tests/workshop-bookings.test.tsx` (extend)

**Interfaces:**
- Consumes: `sendMail` with `cc` (Task 4), `hostEmailFor` and `mailConfigured` (`src/lib/booking-notify.ts`), `ownsWorkshop`, `DEFAULT_CONTACT_EMAIL`, `zoneParts`/`formatInZone`, `getWorkshopPreview` / the admin workshop row for the join link.
- Produces:
  - `setBookingPaid(bookingId: string, paid: boolean, user: { email: string; role: 'admin' | 'seller' }): Promise<{ booking: Booking; linkSent: boolean; reason?: 'no_join_link' | 'mail_failed' | 'already_paid' }>`. Marking paid is one conditional `UPDATE ... WHERE status <> 'PAID' RETURNING`; only the request that wins sends mail. Unpaid sets status back to `DEMO_BOOKING_CREATED` and clears `paidAt` (keeps `linkSentAt`). Free bookings cannot be marked (409).
  - `resendClassLink(bookingId: string, user): Promise<{ linkSent: boolean; reason?: string }>` (requires `PAID`).
  - `classLinkMail(b: Booking, w: Workshop, joinLink: string, hostName: string): { subject: string; text: string }`: workshop title, time in the workshop zone and in the attendee country's zone, the link, host name; every interpolated value passes through the existing `oneLine` guard.
  - Mail: `to` = booking's account email (`userEmail`, never the typed form email), `cc` = `[DEFAULT_CONTACT_EMAIL, hostEmailFor(...)]` deduplicated, `replyTo` = host email, `from` = `"${hostName} via Craftofy" <saved sender address>` (omit `from` over SMTP). Sets `linkSentAt` only after a successful send.
  - Routes: `POST /api/bookings/[id]/paid` body `{ paid: boolean }`; `POST /api/bookings/[id]/send-link`; auth and error shape copied from `src/app/api/workshops/[id]/status/route.ts`.

- [ ] **Step 1: Failing tests:** `marking paid sends one email with to=account email, cc hello + host, replyTo host`; `two concurrent mark-paid calls send exactly one email`; `a workshop with no joinLink marks paid, sends nothing, returns reason no_join_link; resend after adding the link sends`; `mark unpaid returns to DEMO_BOOKING_CREATED and does not email`; `another seller cannot mark a booking (404)`; `a free booking returns 409`; `an attendee name with a newline cannot add a header line`; `mail_failed leaves status PAID and linkSentAt empty`; dashboard test: `the row shows country, a wa.me link and a Mark paid button, then Paid with Resend link`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the test mail sender (`setMailSenderForTests`) in tests.
- [ ] **Step 4: Run** the new tests plus `tests/workshop-bookings.test.tsx`, `tests/booking-*.test.ts*`. Expected: PASS.
- [ ] **Step 5: Commit** "Multi-country workshops: mark paid and email the class link".

### Task 11: Regression pass and local preview

**Files:**
- Test: `tests/multi-country-india-regression.test.ts`

- [ ] **Step 1: Write the regression test:** seed (or build) an India workshop with INR rows and run it through create, map, detail render, book, host mail and visitor mail; assert the outputs equal the strings the pre-change code produced (copy the expected strings from the current passing tests, e.g. `tests/booking-*.test.ts*`).
- [ ] **Step 2: Run the whole suite** `npx vitest run` on Node 22. Expected: all pass (existing failures unrelated to this work, if any, listed in the report, not hidden).
- [ ] **Step 3: Type-check and lint:** `npx tsc --noEmit` and `npm run lint` (if defined). Expected: clean.
- [ ] **Step 4: Preview** on a dev server on another port (`npm run dev -- -p 3100` against `.env.local`): create a Berlin workshop selling to India and Germany, book it as a German attendee, mark it paid, check the email in the test sender log. Do not touch :3000.
- [ ] **Step 5: Commit** the regression test, "Multi-country workshops: India regression pin".
