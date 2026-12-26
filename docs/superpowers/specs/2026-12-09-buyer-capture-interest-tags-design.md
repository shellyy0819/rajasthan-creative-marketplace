# Buyer capture form and interest tags: design

Status: approved by the user on 2026-12-09 (short design, small-to-medium change).

## Intent and why

Craftofy has no way to reach a visitor who liked handmade work but did not enquire or sign up. Enquiries go straight to the maker and Craftofy keeps no copy of the buyer. The goal is to collect consenting buyers, with what they care about, so later steps (a drip of new makers and workshops, Meta retargeting lists) have someone to send to.

## Goals

- An opt-in "get notified" form where a visitor leaves an email (phone optional), a city and the crafts they like.
- Double opt-in: nobody is a subscriber until they click the link in a confirmation email.
- Interest tags stored per subscriber, from three sources: crafts they pick, the category of the page they signed up on, and (only with a ticked checkbox) the categories of products liked on that device.
- Admin can see subscribers, their tags and consent, and export the confirmed ones.
- Unsubscribe link works without signing in.
- Privacy policy text updated for the new data.

## Access (added 2026-12-09)

This is a paid feature, so for now it is admin only. The form is shown only to a signed-in active admin, and the subscribe, verify and resend APIs, the dashboard page and the export are authorised on the server for admins only. Unsubscribe is the one exception: a valid signed link works with no login, so anyone added during testing can always leave. A single function (`subscribersEnabled`) is the switch, so a paid-plan check can replace the admin check later. Opening it to visitors is a later, separate change.

## Non-goals

- Sending the drip or any marketing mail (next step, separate design).
- WhatsApp or SMS sending. Phone is stored but not used yet.
- Meta Pixel, ads, comment-to-DM automation.
- Tagging from anonymous browsing. `product_events` and `workshop_events` stay as they are.

## Anti-goals

- Breaking the privacy page's promise that browsing events cannot be linked across days. Likes are linked only when the visitor ticks the box.
- Discounts or "win" copy: popups offer no savings today and this stays so.
- Any pre-ticked consent box, or marketing consent bundled with the enquiry send.
- A scraping or buying path for contacts: only people who typed their own address.

## Constraints

- Next.js here is a newer version with breaking changes: read the relevant guide in `node_modules/next/dist/docs/` before writing any route, page or caching code.
- Drizzle plus Postgres, migrations in `drizzle/` (latest is `0042`), local DB on :5434, always Node 22.
- Mail goes through `src/lib/mailer.ts` (nodemailer). The site design rules and type scale apply (use the `rang-rajasthan-design` skill for the form UI).
- Existing patterns to copy: honeypot field and `hasLink` check in `src/lib/product-enquiry.ts`, `ApiError`, `EMAIL_RE` in `src/lib/validate.ts`, rate limits and quotas used by the enquiry route, cookie consent in `src/lib/analytics.ts`.
- Sellers and admins keep their role gates; the form is for visitors and signed-in buyers.

## Approaches considered

1. **Dedicated `subscribers` table plus tags column (chosen).** One table, tags as a text array, consent recorded on the row. Simple, queryable, easy to export. Trade-off: a signed-in user who subscribes is not linked to `users` by foreign key, only by matching email, which is fine for now.
2. **Extend `users` with marketing fields.** Fewer tables, but most subscribers will have no account, and soft-deleting a user would tangle with consent records.
3. **Third-party list (Mailchimp, Brevo) with no local table.** Fastest sending, but moves buyer data off-site before the privacy text is approved, and nothing in the repo could use the tags. Rejected for now.

The user agreed to approach 1 and to the likes-as-tags checkbox.

## Design

**Data.** New table `subscribers`: id (uuid), email (unique on lower email), phone (nullable), cityId (nullable), tags (text[]), consentText (text, the exact wording shown), consentAt, confirmToken hash plus expiry, confirmedAt (nullable), unsubscribedAt (nullable), source (page path), likesLinked (boolean), createdAt, updatedAt. Rows with no `confirmedAt` after the token expires are purged.

**Tags.** A fixed list of tag slugs derived from the existing `categories` table (so the form never offers a craft the shop does not have). Page-source tag: the category of the product or listing page where the form was used. Likes tag: when `likesLinked` is true, the server reads `product_likes` for the `rr_vid` cookie actor and adds the categories of those products. Only the server does this lookup; the client never sends likes.

**Form.** Inline block in the footer and on product and maker pages, not a popup (the existing `EngagementPopup` is left alone). Fields: email, craft chips, city (reuse `CityInput`), optional phone, an unticked checkbox "Use what I've liked to suggest crafts", and a consent line saying what they will get and that they can leave any time. Honeypot field as in the enquiry form. Calls `POST /api/subscribers`; the response is always the same "check your email" message, whether or not the address was already known, so the form cannot be used to find out who subscribed.

**Confirm and unsubscribe.** Confirmation email with a signed single-use link, `GET /subscribe/confirm?token=`. Every later mail carries an unsubscribe link, `/unsubscribe?token=`, that works without login. Re-subscribing after unsubscribe needs a fresh confirmation.

**Admin.** A "Subscribers" tab in the existing dashboard tabs: list with tags, city, source, consent time, status, filter by tag and status, CSV export of confirmed rows. Admin only.

**Privacy.** New section in `src/app/privacy/page.tsx` in the same `[bracket]` draft style: what is stored, why, the likes link, retention, how to unsubscribe or ask for deletion. Counsel still to approve, as with the rest of the page.

**Abuse limits.** Per-IP and per-email rate limit using the same mechanism as the enquiry route, honeypot, links rejected in free text fields, email validated with `EMAIL_RE`.

**Tests.** Vitest for validation, tag derivation (picked, page, likes-linked and not linked), token expiry and reuse, same-response behaviour for known emails; component test for the form; Playwright for subscribe, confirm and unsubscribe. Run on Node 22.

## Left to the builder

Exact table and index names, token format and lifetime (suggest 48 hours), rate limit numbers, wording of the consent line and confirmation mail, chip layout, whether the CSV export streams, and the dashboard tab placement. Work on a feature branch off `main`, not on `production`.
