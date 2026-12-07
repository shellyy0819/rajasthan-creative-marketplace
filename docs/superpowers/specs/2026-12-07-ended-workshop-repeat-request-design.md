# Ended workshop: "Pre-book the next one" (ask for another run): design

Date: 2026-12-07. Status: draft for approval. Mockup: https://claude.ai/artifact/7aVgAomuCNmMoPbwcpdKAV (phone and desktop page and dialog, admin tab and overview block, host list, host email, host reply draft, admin pass-on draft, confirm-your-email step). Where this document and the mockup differ, this document wins; the differences are listed under "Mockup differences".

## Intent

A visitor who lands on a workshop or online class that has already ended today reads "This event has ended" and can only share the page or go to the list of upcoming workshops. Someone who wanted to come has nothing to do, and the host never learns that there was demand.

This adds a **Pre-book the next one** action to ended listings. The visitor tells the host they would like to join and picks one of two things: **ask the host to run it again**, or **ask when the next one is**. The request is saved, emailed to the host, and shown to admins and to that host in their dashboards. On phones, Share and Pre-book the next one sit in a bar fixed to the bottom of the screen.

Why: Craftofy's value to a maker is leads (see `2026-11-26-seller-leads-inbox-design.md`). An ended page is a dead end today; this turns it into a lead and a demand signal ("six people asked for this to run again") without payments, accounts or a middleman.

## Goals

- An ended in-person workshop page and an ended online class page, in both page designs (current and taped, see `2026-12-04-workshop-page-design-d-design.md`), show **Pre-book the next one**.
- A visitor can send a request **without signing in**: name, email, an optional phone number, which of the two choices, an optional message. Their **email is confirmed with a one-time code** before the request reaches the host, so a host only ever receives requests from an address that really belongs to the sender.
- Every request is **saved before any email is attempted** (as unverified until the code is confirmed), then emailed to the host once confirmed. A mail failure or a missing host address never loses a request.
- Admins see every request in a new **Repeat requests** dashboard tab (counted per workshop, plus the full list) and in the Requests overview. A host sees only requests for their own workshops, on that workshop's Bookings page.
- A request whose host email did not go out is **visibly flagged to admins** so it can be passed on by hand.
- On phones (900px and below) Share and Pre-book the next one are fixed to the bottom of the screen on ended pages.

## Non-goals

- No email to the visitor beyond the one-time confirmation code, no automatic "the next one is on" email to people who asked, and no waiting list or seat hold. The host replies by email if and when they choose.
- No change to upcoming workshops, the Reserve flow, bookings, payments, or sign-in.
- **"Pre-book" is a request, not a reservation.** Nothing is held for the visitor and no seat count changes. The dialog says so ("Nothing is reserved yet.") because the word "pre-book" could otherwise suggest a seat is secured.
- No public count of requests ("6 people asked") anywhere on the public page.
- No chat or messaging inside Craftofy: replies happen by email, so Craftofy stays out of the middle.
- No automatic retry or resend of a failed host email; an admin forwards it by hand (the row carries the visitor's details and a mailto link).
- No SMS or WhatsApp, and no change to the contact channels shown on live listings (the host's own WhatsApp, call or Instagram buttons stay hidden once a listing has ended).
- No editing of a request by an admin, and no delete button in this version.

## Anti-goals

- A visitor's name, email, phone or message reaching the public site, its HTML, the sitemap, `llms.txt`, analytics events, or logs.
- A host seeing another host's requests, or a seller seeing anything beyond their own workshops.
- Craftofy sending anything to an address the visitor typed except the one-time code, and that code is capped hard (see the endpoint) so the form cannot be used to mail-bomb a stranger. Everything else goes only to the host's own address (or the team's).
- A visitor's **phone number** reaching a host (in any email, any draft, or the host's dashboard list), the public site, analytics, or logs. It is for Craftofy admins only (decided by the owner on 2026-12-07: a host can never see it).
- A request reaching a host before its email was confirmed, or unconfirmed rows showing up in any list or count.
- A flood of requests turning a host's inbox into spam, or the form becoming a tool to mail-bomb one host.
- A lost request: a row missing because mail failed, or a double row from a double click or a retry.
- A broken ended page: the new button must not appear on upcoming listings, drafts or archived ones.
- Any new colour, font, or text size outside the site's own scale (see the `rang-rajasthan-design` skill).

## Constraints

- **Branch.** At the time of writing PR #152 (taped design) is open and unmerged, so build in a new worktree off `feat/workshop-page-design-d` and open the PR against that branch (a stacked PR whose diff shows only this work); retarget it to `production` once #152 merges. The migration takes the next free number at build time.
- **Both page designs.** `/workshops/[slug]` renders `CraftDetail`/`ClassDetail` (current) or `CraftDetailTaped`/`ClassDetailTaped` (taped) depending on the site-wide `workshop_design` setting. The new behaviour must work in whichever is live, and in the admin preview. Taped components exist only on branch `feat/workshop-page-design-d` (PR #152) until it merges; build on top of it, or after it merges.
- **Seller and admin restrictions stay**: a seller sees only their own workshops' requests; the admin tab is admin only (`requireAdminPage`, sellers get a 404); a host may not close requests (admin only).
- **Reuse before writing**: `BookingDialog.tsx` (native `<dialog>`, Escape, backdrop, focus return), `.admin-table`, `.status-pill`, `.requests-block`/`.requests-count`, `Toast`, `Breadcrumbs`, `src/lib/rate-limit.ts` (`createLimiter`) and `src/lib/engagement-limits.ts`, `hostEmailFor()` and the team fallback in `src/lib/booking-notify.ts`/`workshop-notify.ts`, `listWorkshopBookings()` for the per-workshop ownership rule.
- **Design rules** (the `rang-rajasthan-design` skill): DM Sans, tokens from `globals.css` only, sizes from the type scale (dialog title 22px, card title 13px 600, body 12px, labels 10px 700 caps, inputs and buttons as the site's existing controls), no new hex values (the mockup uses plain hexes only because it is a picture), light and dark from tokens, each fact said once, check 390px, about 820px and 1280px. A source-contract test pins the new CSS's sizes to the site's.
- **Next.js**: this version has breaking changes. Read the relevant guide in `node_modules/next/dist/docs/` before writing the route handlers and pages.
- **Schema** changes go through drizzle: edit `src/db/schema.ts`, run `npm run db:generate`; the migration takes the next free number at build time (production already has `0040`; another open branch also wants `0041`). Tests use PGlite with every migration. Run everything on Node 22.
- **Mail** goes through `src/lib/mailer.ts` (`sendMail`, `mailConfigured`), best effort, never throwing to the visitor, the way `notifyBooking` does.
- The dev server on :3000 and `.env.local` (local database) are the user's; never use `.env.backend` or production data.

## Approaches

1. **A new table and endpoint, separate from bookings (chosen).** One table `workshop_repeat_requests`, one public endpoint, one admin tab, one section on the existing Bookings page. Cost: a migration and a small amount of new code. Why: a request is not a booking (no seats, no price, no signed-in user) and its life is different (open or closed, mail state).
2. **Store it as a booking with a new status.** Rejected: `bookings.userId` is required and references a signed-in user, bookings carry seats and totals, and reservation counts and seat maths would have to skip these rows everywhere.
3. **Email only, nothing stored.** Rejected by the owner: admins and hosts need to see demand, and an email alone is easy to lose.
4. **Open the host's own WhatsApp or Instagram with a prefilled message.** Rejected: ended listings deliberately hide host contact channels, it gives Craftofy no record and no demand signal, and not every host has such a channel.
5. **Form placement.** A dialog on desktop and a bottom sheet on phones (chosen; one component, the sheet is a CSS variant of the same `<dialog>`), rather than an inline form in the page (it lengthens a page whose point is the hero) or a separate route (breaks the "stay on the page" feel).

## What the visitor sees

**Ended page, desktop and tablet.** The existing dashed notice ("This event has ended. See upcoming workshops") stays. Under it, in the hero, sit two buttons: **Pre-book the next one** (primary) and **Share** (when the page gives the viewer Share). Nothing else on the page changes.

**Ended page, phone (900px and below).** The same two controls are fixed to the bottom of the screen on a solid bar (Share on the left as an outline button with its icon, Pre-book the next one filling the rest), matching how the upcoming page's main action bar behaves today (`.ct-actions` in the taped design, `.cr-actions` and `.cd-actions` in the current one). Share is **not** repeated in the hero on phones, so it appears once per screen size. When the viewer may not see Share, Pre-book the next one takes the full width. The page gets bottom padding so the bar never covers the last line. The controls are one set of markup: in the hero on wide screens, fixed on narrow ones.

**The dialog (a bottom sheet on phones).** Title: "Pre-book the next one" (the same words for an online class). One line under it: "This one has ended. Tell the host you'd like a place next time. Nothing is reserved yet." Then:

1. Two choice cards, one selected, "Run it again: Ask the host to hold another one." and "When is the next one?: Ask the host if a new date is planned." Default: Run it again.
2. **Your name** (required, up to 80 characters), **Email** (required, valid address, up to 254), **Phone** (optional, with the hint "Only Craftofy sees this. It is never sent to the host."; checked with the site's shared phone rule in `src/lib/phone.ts` and stored in its compact form; not verified), **Message** (optional, up to 500 characters, placeholder "Preferred dates, how many of you…").
3. **Continue** (green, shows the site's button spinner while pending) and the line "We'll email you a 6-digit code to confirm your address. The host then replies to you directly by email."

**Confirm your email (second step, same dialog).** After **Continue** the sheet shows "Confirm your email": "We sent a 6-digit code to <email>. It expires in 10 minutes.", one code field (numeric keypad on phones), **Confirm and send to host** (primary), and under it **Resend code** (disabled with a short countdown after each send). A **Back** button at the top left (an arrow and the word Back, on phone and desktop alike) returns to the form with everything kept; that is also how the visitor corrects a mistyped email, so there is no separate "Change email" link. Wrong, expired and too-many-tries codes show the server's specific message inline, exactly as the host-a-workshop form does.

The fields start empty (see "Mockup differences"). Errors that a visitor can fix appear inline in the form with the server's specific message (the pattern in `workshop-requests-shared.ts`); anything they cannot fix says "Something went wrong. Please mail us at <contact email>."

**After confirming.** The sheet changes to "Request sent": "We've asked the host to run this workshop again." (or "…when the next one is.") and "The host can reply to <their email>." with **See upcoming workshops** (primary) and **Close**. A second send of the same thing is quietly treated as already sent (see Rules).

## What gets saved and who is told

**Table `workshop_repeat_requests`:**

| Column | Notes |
|---|---|
| `id` | uuid primary key, random |
| `created_at` | timestamptz, now |
| `workshop_id` | text, the listing's public id (`w12`), same type as `bookings.workshop_id`; no foreign key, like bookings; indexed with `created_at` |
| `workshop_title` | text, copied at the time (like `bookings.title`), so a renamed or removed listing still reads right |
| `kind` | `'again'` (Run it again) or `'next'` (When is the next one?); a check constraint |
| `name`, `email` | the visitor's, as typed (email lower-cased) |
| `phone` | nullable; the compact form from `normalizePhone`. **Staff only**: read only by the admin tab's query, never selected by the host's list, any email, or any draft |
| `verified_at` | null until the emailed code is confirmed. Every list, count, duplicate check and rate-limit count in this document means rows where this is set |
| `code_hash`, `code_expires_at`, `code_attempts`, `code_sent_at`, `code_sends` | the confirmation code state, exactly as `workshop_requests` keeps it (only an HMAC of the code is stored) |
| `message` | nullable text, up to 500 characters |
| `mail_state` | `'sent'` (to the host), `'sent_to_team'` (the host has no address, so the Craftofy team got it instead) or `'not_sent'`; a check constraint |
| `closed_at` | nullable; set when an admin marks it closed |

**Order of events** for one valid request: (0) the visitor submits the form: the server validates, saves the row **unverified** with `mail_state = 'not_sent'`, and emails the code to the typed address (if the code cannot be sent, because mail is not configured or sending fails, the request is **not** stored and the visitor sees "We could not send the code right now. Please try again in a few minutes."); the visitor confirms the code, which sets `verified_at`; only then does the rest run. (1) the row is already saved; (2) work out the recipient with `hostEmailFor(workshopId)`; when it returns null, the Craftofy team recipients (`teamRecipients`), as bookings do today; (3) send; (4) on success set `mail_state` to `'sent'`, or to `'sent_to_team'` when the team fallback was used. If mail is not configured, there is no recipient, or sending throws, the row stays `not_sent`, the visitor still sees success, and admins see the red **Email not sent** flag. A request that only reached the team is flagged too, in amber (**Sent to team only**), because the host never saw it: an admin passes it on.

**The host email.** To the host (or team). `Reply-To` is the visitor, so Reply writes to them. Subject: "Someone asked you to run "<title>" again" (or "…asked when the next "<title>" is"). Body: who (name and email, single-lined), what they asked, their message (if any), "Reply to this email to answer <name> directly. Craftofy takes no payment and stays out of the conversation.", and a link to the workshop's Bookings page in the dashboard. A visitor's name or message can never inject headers or extra lines: strip line breaks from anything that goes in a header or a one-line field (the `oneLine` helper in `booking-notify.ts`). Admins are not copied on every request; they see them in the dashboard.

**Visitor email: the code only.** After a request is confirmed, the visitor gets no further email; the confirmation is the on-screen sheet. The code email reuses the host-a-workshop wording pattern: subject "Your Craftofy verification code", body "Your Craftofy verification code is 123456. It expires in 10 minutes. If you did not ask to pre-book on Craftofy, you can ignore this email." The host email states that the sender's address was confirmed by a code.

**The phone number is never in any email.** Not the host email, not the team fallback copy, not the admin's pass-on draft, not the host's reply draft, and not any `mailto:` link. It appears only in the admin tab (a line under the visitor's email) and the row in the database.

## The endpoint and its protections

`POST /api/repeat-requests` (public, no sign-in), body `{ workshopId, kind, name, email, phone?, message?, companyWebsite? }`. It answers 201 `{ ok: true, id, needsCode: true }`, or `needsCode: false` for a duplicate (below). Two more public routes mirror the host-a-workshop ones: `POST /api/repeat-requests/verify` `{ id, code }` (confirms the code; the one call that confirms it triggers the host email, so repeating it never sends a second mail) and `POST /api/repeat-requests/resend` `{ id }`. Validation is on the server; the form mirrors it with `required`, `type`, `maxLength`, and shared limits kept in a `src/lib/*-shared.ts` file that a test shows the server and form agree on.

- The workshop must exist, be `APPROVED`, and **be ended** by the same rule the page uses to decide `ended` (a shared helper, not a second copy). Otherwise 404 for unknown, draft or archived, and 409 "This workshop has not ended yet." for a live one.
- Hidden spam-trap field `companyWebsite` (same as `POST /api/workshop-requests`): when filled, pretend success and store nothing.
- **Links are not allowed** in the name or message, the same rule that anonymous product enquiries follow (`product-enquiry.ts`).
- **Rate limits.** In-memory limiters (`createLimiter`, in `engagement-limits.ts` beside the enquiry ones, checked together before any is spent) for the per-IP cap (5 per hour) and the all-anonymous cap (100 per hour); these reset on a restart and are per process, like the enquiry limiters, which is acceptable for the production setup of one container. The two caps that protect a host's inbox are **counted from the table instead**, so a restart cannot reset them: at most 2 requests per email and workshop per day, and at most 20 per workshop per day (the `workshop_id, created_at` index serves both). Over a limit: 429 "Too many requests." (proposed numbers; the builder may tune them with the enquiry limits in view).
- **Confirmation code**: the code logic of `workshop-requests.ts` (6 digits, valid 10 minutes, 5 tries per code, 5 emails per request, 60 seconds between emails, HMAC with `NEXTAUTH_SECRET`, unverified rows deleted after 24 hours) is lifted into a small shared module so both features use one copy with the same constants. Extra cap because the code goes to an address the visitor typed: at most 3 code emails per address per day across all workshops, counted from the table. Unverified rows are invisible to every list, count and limit that protects a host.
- **Duplicates**: a **verified** request with the same email, workshop and `kind` within 24 hours makes a new submit return success with `needsCode: false` and store nothing new (no code is sent either), so a double click or a retry never makes two rows or two emails. A different `kind` from the same person within that day is allowed (they may genuinely want both answers).
- Success: 201; the page layout is not revalidated (nothing public changed).

`PATCH /api/repeat-requests/[id]` (admin only, `requireAdmin`): `{ closed: boolean }` sets or clears `closed_at`.

## Where people see requests

**Admin: new tab `/dashboard/repeat-requests`**, added to `AdminTabs` after "Workshop requests", label **Repeat requests**; admin only. Two parts, as in the mockup:

- **By workshop**: one row per workshop with at least one open request: workshop and host, how many "Run it again", how many "When is the next one?", the latest request's date, and a **View requests** button that filters the list below to that workshop. Sorted by total open requests, most first.
- **All requests**: newest first; received (IST), workshop, visitor (name, email as a mailto link, and, when given, the phone number on a line under it; admin only), what they asked, message, **host email** (a green **Sent to host** pill, an amber **Sent to team only** pill, a red **Email not sent** pill, or a grey **Closed** pill), and **Pass on to host** (only on rows whose host email did not go out) and **Mark closed** (or **Reopen**) buttons. A note under the heading explains the amber and red pills: the host did not get the mail (no address, or it failed), so pass the request on by hand. The list shows the latest 50 with the rest reachable by paging or a **Show more** button (builder's choice, matching the dashboard's other long lists).

**Admin: `/dashboard/requests` overview** gets a **Repeat requests** block under the existing ones: the latest `PREVIEW` (15) requests numbered, each "workshop · name asked to run it again / for the next date · date" with its pill, and the existing "and N more: open the Repeat requests tab" line. When any request did not reach its host (red or amber pill), a red notice sits at the top of the Requests page: "2 repeat requests did not reach their host. Email not sent: 1 · Sent to team only: 1", with the link **Open Repeat requests to pass them on**. The overview itself has no buttons, like its other blocks: acting happens in the kind's own tab.

**Host: the existing Bookings page**, `/dashboard/workshops/[id]/bookings`, gains a second section under Reservations, **Asked for another run** with a count: received, name, email (mailto), what they asked, message, and a **Reply by email** button that opens the reply draft described below. Access is exactly the page's existing rule: an admin may open any workshop, a seller only their own (anything else is a 404), enforced in a new `listRepeatRequests(workshopId, user)` that reuses the ownership check `listWorkshopBookings` uses. The page's header line adds "6 people asked for another run." Closed requests are hidden from the host's list.

**One shared draft editor, used twice here.** The reply draft is built as a reusable client component, `MailDraftDialog` (in `src/components/`), not a one-off, so the same editor serves every "write this email by hand" action on the site. Its inputs: `to` (read-only when known, an editable box when it is not), `subject`, `templates` (a list of `{ label, body }`; chips appear only when there are two or more; with one there are no chips), the starting template, and an optional `title` and `context` line. It is a native `<dialog>` like `BookingDialog` (focus trap, Escape, backdrop, focus returns to the button that opened it) and it is plain text on purpose: a `mailto:` link cannot carry bold, lists or links, so there is no rich-text toolbar. What it does:

- An editable **Subject** and an editable **Message** (a plain textarea that keeps line breaks; text inside `[brackets]` is for the person to fill in).
- **Open in my email app**: a `mailto:` built from the current To, Subject and Message, URL-encoded with CRLF line breaks, the message trimmed to a length mail apps accept. **Copy text**: copies subject and message for people with no mail app set up.
- The line "This opens in your own email app, where you can still change anything and send it yourself. Craftofy does not send it for you."
- It sends nothing to the server. It never mails anyone itself, which keeps the anti-goal above (nothing is ever mailed to an address a visitor typed).

*Use 1, the host replying to a visitor* (Bookings page, **Reply by email**): title "Reply to <name>", To read-only (the visitor's address), Subject "Re: <workshop title>", two templates as chips: **I have a new date** ("Hi <first name>, thanks for asking about "<title>". I'm planning another one on [date] at [place]. Would you like me to keep a place for you? Warm regards, [Your name]") and **No date yet** ("…I don't have a new date yet. I'll write to you as soon as I do."). The default chip follows what the visitor asked.

*Use 2, an admin passing a request on* (opened from the **Repeat requests** tab only: the red notice on the Requests page leads there; in the tab, on rows flagged **Email not sent** or **Sent to team only**, button **Pass on to host**): title "Pass on to the host", To is the host's address from `hostEmailFor` (read-only; an empty, editable box when no host address is known), Subject "Someone asked you to run "<title>" again", one template (no chips) that carries the visitor's name, email, choice and message, and ends "Please reply to <first name> directly. Craftofy takes no payment and stays out of the conversation. Thanks, [Your name]". The host's address is looked up on the server for admins only and is never sent to any other viewer. Passing a request on does not change its pill by itself; the admin marks the request closed when done.

*Later uses (not in this version):* the leads inbox's "reply by email" (`2026-11-26-seller-leads-inbox-design.md`) can adopt the same component.

## Analytics

Two GA4 events in `src/lib/ga-events.ts`, with the listing's public id and nothing personal: `repeat_open` (the dialog opened, `workshop_id`, `placement` bar or hero) and `repeat_send` (the form was submitted, `workshop_id`, `kind`) and `repeat_confirm` (the code was confirmed, `workshop_id`, `kind`). Register nothing the page does not already allow: no name, email, message, or host contact in any event (the existing rule in that file).

## Mockup differences

- The mockup's fields are pre-filled with a sample name and email to show a finished form. In the product they start empty (the public workshop page is cached and does not read the signed-in session; filling from the session is a later nicety).
- Colours in the mockup are plain hex values; the build uses the tokens (`--haveli`, `--haveli-ink`, `--card-2`, `--chip-green`, `--line`, `--control-border`, and so on), so dark mode works from tokens alone.
- The mockup draws the taped design only. The current design gets the same controls and dialog in its own existing look.

## Edge cases the build must handle

- The host's account was deleted or has no email, and the workshop has no private contact email: team recipients get it. No team recipients configured: the row stays `not_sent`.
- A workshop is renamed, archived, or removed after requests exist: rows keep `workshop_title`; the admin tab still lists them; an archived or removed listing no longer accepts new ones.
- An online class that has ended gets the same button with "class" wording; one that is still running (it has sessions to come) does not (it is not ended).
- Admin preview of the taped design (`previewing`) shows the controls, and a request sent from a preview is a real request (admins can mark it closed).
- Phone widths between 700 and 900px use the bar too; at 901px and above the controls are in the hero.
- Dark mode, reduced motion, and keyboard use: the dialog traps focus, Escape closes it, focus returns to **Pre-book the next one**; the choice cards are real buttons with `aria-pressed`; no horizontal scroll at 390px.

## Open decisions (proposed defaults)

1. **Retention**: keep requests 12 months, matching the leads inbox spec's proposed default. The purge mechanism is left to the builder (a simple delete of older rows when the admin tab loads is acceptable); a different period is a one-line change. *Owner to confirm.*
2. **Rate-limit numbers** above are proposals.

Calls made while writing this (not asked of the owner): a request that cannot get its code emailed is not stored; three mail states so a team-only delivery is flagged; the two inbox-protecting caps counted from the table; the stacked-PR plan above.

## Left to the builder

Exact CSS (reusing the taped and current bar patterns), file and component names (a shared client component for the button and dialog is expected), the paging style of the admin list, the precise wording of error messages, tests (PGlite for the table and access rules, route tests for validation, limits, duplicates, spam trap and mail states, a page test per design for ended and not-ended, a source-contract test for the new CSS sizes), and the migration number.
