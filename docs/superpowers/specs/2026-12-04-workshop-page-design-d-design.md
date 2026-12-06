# Workshop page design D ("taped haveli"), behind an admin switch

Date: 2026-12-04
Branch: `feat/workshop-page-design-d` (from `production`)
Design reference: canvas https://claude.ai/artifact/QxJGAJhRWRPGNopztVpmTZ, column D (`Taped`, `Yoga`, desktop / tablet / phone)

## Why

The in-person workshop page (for example `/workshops/trinket-tray-painting-workshop-w7`) looks plain. The owner wants it to show creativity at a glance, in the site's own Rajasthani look, without inventing anything the host did not enter. Design D was chosen after comparing four directions. It must not go live until an admin has checked it on real workshops.

## Goals

- A new component that renders every in-person listing page (workshops, meetups, pop-ups and flea markets; everything `CraftDetail` renders today) in design D, built only from the fields a host fills in.
- One site-wide switch, `Current` or `New design`, that an admin flips from `/dashboard/workshops`. Off by default.
- Before flipping it, an admin can preview **every** workshop page on the live site in the new design. Only that admin sees it; everyone else keeps the current design.
- Flipping back is instant and needs no deploy.

## Non-goals

- Seasonal colour themes do not change the new decoration colours (owner's decision).
- No per-workshop switch.
- No new host fields, no form changes.
- The current `CraftDetail` is not deleted or changed (it is removed later, in its own change, once D has been live for a while).
- Page metadata, JSON-LD, URLs and breadcrumbs stay exactly as they are.

## Online classes (`ClassDetailTaped`)

Online classes (kind `class` or mode `online`) were first left out and are now covered by the same design and the same switch. `ClassDetailTaped` renders them in the taped look, with root `<div class="ct ct-online">` (the in-person root stays exactly `ct`). `/workshops/[slug]` and the dashboard preview call `designForRequest()` for every listing, so the one setting, the admin preview cookie and the Stop preview button apply to classes as they do to in-person pages; `ClassDetail` stays as the `Current` design.

- Same props as `ClassDetail` and only the fields it shows, through the same helpers (`contactChannels`, `describeNext`, `nextSession`, `upcomingSessions`, `artKind`). The decorative pieces (garland, tassels, frieze, scallops, topic squiggle) are shared with the in-person page in `tapedParts.tsx`; styles reuse the `ct-*` rules, and `ClassDetailTaped.css` adds only what a class needs.
- Band: eyebrow `ONLINE CLASS · TOPIC`, title, description, the photo stack (illustration when there are none) and the free trial as a small marigold label taped over the photos. Ended classes get the dashed notice, scalloped foot and ENDED stamp, and no contact card.
- Contact card (live, with a main channel): price summary once (`Free`, `From ₹X`, or `₹X a class`), the pay-the-instructor line once, the main button, other channel buttons, Share. On phones the main button and Share are the fixed bottom bar, as on the in-person page. With no channel there is no card and the price is a `PRICE` tile.
- Bento tiles, each only with data: next class, where (live platform with the private-link note, or venue, Maps link for hybrid), instructor (photo or initials, bio, certifications, profile and other channel icons), for (level, languages), each class (length) and starts.
- Taped notes for the upcoming classes, the plans (or the free statement) and, for live classes with a main channel, how to join.

## Anti-goals (would make this a failure even if it works)

- Anything on the page that the host did not enter or that is not derived from what they entered (no invented icons per item, captions, durations, bios, sample copy).
- A visitor seeing the new design before it is published, including through a DB error or a cached page.
- The switch failing open: if the setting cannot be read, everyone gets `Current`.
- Losing a feature the current page has (see "Parity" below).

## Constraints

- Rang Rajasthan design skill: tokens only (light and dark), DM Sans only, the site type scale (h1 `clamp(30px,4vw,44px)`, section h2 `clamp(22px,2.4vw,26px)`, card title 18px, lead 14px/1.8, body 12px, notes 11px, labels 10px/700, eyebrow 9px/700/2px, price 22px). The canvas sizes already follow this.
- Decorative colours used in the canvas that are not tokens (marigold `#e9a23b`, leaf `#7fae7a`, rose `#c9467a`, indigo `#3d52a0`, garland shadow `#2e4133`) must become named tokens in `globals.css` with dark-mode values, not hex in the component CSS. They are fixed: they are **not** added to the admin colour themes (`src/lib/themes/`), so a seasonal theme does not change them (owner's decision).
- Photos follow the skill: cover first, up to three, open in `PhotoViewer`, alt "Title, photo n of N"; illustration (`ClassIllustration` with `artKind(w)`) when there are none.
- Breakpoints 900px and 600-760px; check 390, about 820 and 1280.
- `prefers-reduced-motion` turns off every animation.
- Tests on Node 22.

## Approaches considered

1. **Saved site setting plus dashboard-only preview.** Cheapest; preview limited to the dashboard preview page, without the site header and footer.
2. **Saved site setting plus a live-site preview for admins (chosen).** Same switch, plus an admin-only preview cookie, like the existing colour-theme preview, so an admin browses all real workshop pages in the new design before publishing. The owner asked that the preview cover all workshops for the admin.
3. **Code flag and redeploy.** Rejected: takes the decision away from admins.

## Design

### 1. The switch (site setting)

- New module `src/lib/workshop-design.ts`, modelled on `src/lib/share-settings.ts`:
  - `type WorkshopDesign = 'current' | 'taped'`, stored in `app_settings` under key `workshop_design` as `{ design }`.
  - `getWorkshopDesignSetting()`, `saveWorkshopDesign(input, actorEmail)` (validates with `oneOf`, upserts, clears cache).
  - `workshopDesign()` cached in memory 15 s; on any read error returns `'current'`.
- No migration: `app_settings` already exists.
- API: `GET` / `PUT /api/admin/settings/workshop-design` (admin only via `requireAdmin`, same shape as the Share setting route) reads and saves the setting. The workshop page is rendered per request, so the only lag is the 15 s in-memory cache on each server instance: publishing or switching back reaches every visitor within about 15 seconds (builder's call; acceptable as "instant").

### 2. Admin preview (cookie)

- Cookie `rr_workshop_design_preview=taped`, HttpOnly, SameSite=lax, Secure on https, Path=/, set and cleared by `POST` / `DELETE /api/admin/workshop-design/preview` (admin only), same shape as `api/admin/themes/preview`.
- One server helper decides the design for a request: `designFor(session, cookieValue)` returns `'taped'` when the setting is `taped`, or when the cookie is `taped` **and** the viewer is an active admin; otherwise `'current'`. A non-admin with the cookie gets `current`.
- While an admin is previewing and the setting is still `current`, the workshop page shows a small bar at the top: "You are previewing the new workshop design. Only you can see it." with a "Stop preview" button (calls `DELETE`) and a link to the dashboard. Visitors never get this bar.
- The dashboard preview page `/dashboard/workshops/[id]` uses the same helper, so it shows whichever design the admin is looking at.

### 3. Dashboard control

On `/dashboard/workshops`, above the list, a small panel "Workshop page design":
- Status line: "Live for everyone: Current design" or "Live for everyone: New design".
- When live is `Current`:
  - "Preview new design" (sets the cookie; label becomes "Previewing: on, Stop preview").
  - "Publish new design" (primary) with a confirm dialog: "Every in-person workshop, meetup, pop-up and market page will switch to the new design for all visitors."
- When live is `New design`: "Switch back to current design" (outline) with confirm.
- Buttons follow the controls rules (`--control-h`, `.button`, `.button.primary`), show `aria-busy` while pending, and report the result with `Toast`.

### 4. Public page wiring

`src/app/workshops/[slug]/page.tsx` keeps its `isClass` check. For the non-class branch it renders `CraftDetailTaped` when `designFor(...)` is `taped`, otherwise `CraftDetail`, with the same props (`w`, `ended`, `share`). The page already reads the session for Share, so reading the cookie does not change how it is cached.

### 5. The component `CraftDetailTaped`

Files: `src/components/class/CraftDetailTaped.tsx`, `CraftDetailTaped.css` (tokens only), plus a small client component for the photo stack. Same props as `CraftDetail`.

Sections, top to bottom, and where each value comes from:

| Part | Source |
|---|---|
| Green band with marigold garland, three swaying tassels, arch frieze at the foot | decoration, identical on every page, `aria-hidden` |
| Breadcrumb | unchanged (rendered by the page, not the component) |
| Eyebrow `WORKSHOP · TOPIC · CITY`, hand-drawn squiggle under the topic | `w.kind` (existing `KIND` map), `w.topic.name`, `w.city` |
| h1, lead | `w.title`, `w.description` |
| Ended notice | `ended`, same text and link as today |
| Photo stack (taped polaroids in front of a dashed arch) | `w.images`: 0 = topic illustration in one polaroid; 1 = one polaroid; 2-3 = stacked, click or keyboard brings a back photo forward with a 0.7 s transition; clicking the front photo opens `PhotoViewer` at that photo |
| Booking card (taped, overlaps the band) | price or "Free" (`w.type`, `w.pricePaise`), seat dots and "n of N seats left" / "Full" (`w.seats`, `w.booked`), `ReserveButton` when bookable, else the host's primary channel button, Share slot, the existing no-payment note. Seat dots become the existing bar when `seats > 24` |
| Bento facts | When (date tile from `w.date`, `clock12(w.time)`, end date, `startsIn`), Where (`w.venue`, city link, Open in Maps), Host (initials, name or profile link, `InstructorBio`, `HostProfileLink`, channel icons), For (`w.level`, `w.languages`), Group (`w.seats`, `w.minAge`). A tile is left out when its data is missing; the grid reflows |
| "What you will make" taped notes | `w.makes` (title + text only, no icons) |
| Included / What to bring arch cards | `w.included`, `w.bring`; one card if only one list |

Ended event (builder's call, matches today): no booking card at all, only the ended notice and a standalone Share; the band then ends without the overlap and no phone bottom bar is shown.

Behaviour:
- Phones (below 760px): a fixed bottom bar with the same Reserve (or primary channel) control; the in-card copy of that control is hidden at that width, so it appears once.
- Hover tilt on notes, scroll-in fade (`animation-timeline: view()` inside `@supports`), garland sway; all off under reduced motion.
- GA tracking (`WorkshopTrackedLink`, `placement="page"`) kept on every channel link.

### Parity with today's page (must all still work)

Every kind (workshop, meetup, pop-up, flea market, with the eyebrow from the existing `KIND` map; meetups and markets often have no seats, makes or host profile); ended event; free workshop; no seats (no seat UI, channel button instead of Reserve); full workshop; multi-day (`endsOn`); no venue; no city slug; host with and without profile; `InstructorBio`; contact icons; Share visible or not; 0, 1, 2, 3+ photos; no makes / included / bring.

## Tests

- `tests/workshop-design-setting.test.ts`: default `current`, save validates, read error returns `current`, cache cleared on save.
- `tests/workshop-design-api.test.ts`: setting route and preview route are admin only (401/403 for others), cookie attributes.
- `tests/workshop-design-choice.test.ts`: `designFor` truth table (setting x cookie x admin / non-admin / inactive admin).
- `tests/craft-detail-taped.test.tsx`: static render for each parity case above; no text that is not from the fixture; alt text on photos.
- `tests/craft-detail-taped-type-scale.test.ts`: pins h1, h2, lead, price, label, eyebrow sizes in `CraftDetailTaped.css` to `globals.css`; no hex values in the CSS.
- `tests/workshops-admin.test.tsx`: the new panel's states.
- Manual: preview on, browse three real workshops (one with photos, one without, one ended) at 390 / 820 / 1280, light and dark; publish; switch back.

## Left to the builder

- Exact names of the new colour tokens and their dark values.
- How the photo stack lays out three photos (third peeks behind on the left is the suggestion).
- Where the preview bar component lives and its exact styling.
- Whether the dashboard panel is its own component (recommended) or part of `WorkshopsAdmin`.
