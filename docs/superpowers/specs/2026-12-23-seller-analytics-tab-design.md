# Seller Analysis tab: design

## Intent

Sellers (and workshop hosts, who are sellers with a hosted workshop) ask how their listings do. Craftofy does not take payment, so the only honest signals are how many people looked, how many tried to make contact, and how many liked a product. This adds an **Analysis** tab beside My Products and My Workshops on the seller dashboard. It is hidden for everyone until an admin switches it on for a specific seller, so it can be rolled out a few sellers at a time.

A clickable prototype with invented data exists as an artifact ("Seller analytics view"); the layout and wording here follow it.

## Goals

- An admin can switch the Analysis tab on or off for each seller. Default off, including for every existing seller.
- A switched-on seller sees: visitors, contact clicks, contact rate and likes for a picked period, each with its change on the period before; a daily trend; contact channels; best product of the last 7 days; per-listing performance.
- Period filter: Weekly (7 days), Monthly (30), Quarterly (90), Yearly (365).
- A seller sees only their own numbers.

## Non-goals and anti-goals

- No purchase, order or revenue figures anywhere. Craftofy cannot track them.
- No partial access: the switch gives the whole tab or nothing.
- Never show a made-up zero or a misleading percentage when history is too short.
- A seller must never be able to read another seller's numbers by changing a URL or request.

## Constraints

- Events are anonymous and the visitor id changes every UTC day, so "visitors" are visitor-days (see `seller-engagement.ts`). Bots and admins are not recorded. Artist-page contacts are not recorded.
- Likes exist for products only (`product_likes`). Time on page exists for products only (`product_dwell`).
- Follow the site's design tokens and type scale (rang-rajasthan-design skill) and the existing role gates: a seller can never reach admin pages.
- Base branch is `production`. Node 22.

## Approaches

1. **A flag on `seller_profiles` (chosen).** `analytics_enabled boolean not null default false`. Simple, one place to read it, existing sellers stay off, no new concept in the role system.
2. A new role `analyst` in `user_roles`. Fits "permissions" loosely, but roles decide which area of the site a person may enter; this is a per-feature grant on a seller, and the role resolver is a hot path.
3. A list of seller ids in `app_settings`. No migration, but ids in a settings blob are not cleaned up when a user is deleted and cannot be joined in the Users list.

## Decisions

**Access.** The tab shows only when `analytics_enabled` is true **and** the seller has at least one non-draft product or workshop. The page `/dashboard/analysis` checks both on the server and answers 404 otherwise. All queries take the seller id from the session, never from the request.

**Admin control.** On the Users page, each seller row gets an "Analytics" switch. `PATCH /api/admin/users/[id]` accepts `analyticsAccess` (admin only; same validation style as `active`). The switch is for seller accounts only.

**Admin preview.** An admin can open `/dashboard/analysis?seller=<id>` from a "View analytics" link on the Users row, read-only, whether or not the switch is on. Only there, an admin also sees the "How the numbers are worked out" notes (a seller never sees them). This is the one place `?seller=` is honoured, and only for admins.

**When a period is available.** Coverage starts at the later of (a) the seller's earliest non-draft listing and (b) the day the site began recording events (the earliest `product_events` / `workshop_events` day). With `age` = days since then:

- A period of P days is offered only if `age >= P` (7, 30, 90, 365). If none is offered yet, the tab says when weekly unlocks.
- The change against the period before is shown only if `age >= 2P`. Between P and 2P the totals show with "Comparison from <date>" in place of the percentage. (Calls of mine: this keeps the stated rule that a period needs P days of history, and avoids comparing against a period that was mostly before the listing existed.)

**Metrics.**

- Visitors = distinct visitor-days with a `view` event on any of the seller's listings.
- Contact clicks = distinct visitor-days with any `contact_*` event. Contact rate = contact clicks / visitors.
- Likes = `product_likes` rows created in the window, products only.
- Best product of the last 7 days = most contact clicks, then most visitors; products only. A seller with only workshops gets their best workshop instead.
- Per-listing table: visitors, change, contacts, likes (products), time on page (products).
- Contact channels: clicks per method (call, WhatsApp, email, Instagram, YouTube, website, copied).

**UI.** `SellerTabs` gains an Analysis link (only when allowed) and is passed the flag by both the products and workshops pages. Controls and sizes come from the existing classes. Charts are plain SVG (no new dependency). The Compare dropdown sits at the right of the tab row and shows only on the Analysis tab.

## Left to the builder

- Exact SQL (reuse the visitor-day union in `seller-engagement.ts`; add a per-day series and per-listing breakdown).
- Chart component details, loading and empty states, mobile layout at 390 / 700 / 1280.
- Tests: access gate (flag off, no listing, other seller's id, admin preview), period availability rule at the boundaries (age 6, 7, 13, 14 for weekly), the PATCH validation, and a type-scale source-contract test for the new stylesheet.
- Migration `0049_seller_analytics.sql`, numbered after open PR #164's migrations (0047, 0048); production is at 0046.
