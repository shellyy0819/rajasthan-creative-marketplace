# Ended workshop "Pre-book the next one" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, this session) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On an ended workshop or online class, a visitor confirms their email with a code and asks the host to run it again or to say when the next one is; admins and the host see the requests; Share and the new button sit in a fixed bar on phones.

**Architecture:** One new table `workshop_repeat_requests`; a lib module (`repeat-requests.ts`) that owns validation, the code flow and the host email; four public/admin API routes; one client button+dialog (`PreBookButton`) placed by one small component (`EndedActions`) into all four detail designs; one reusable plain-text draft dialog (`MailDraftDialog`) used by the host list and the admin tab. The email-code logic is lifted out of `workshop-requests.ts` into `email-code.ts`.

**Tech Stack:** Next.js 16 (read `node_modules/next/dist/docs/` before route code), React, Drizzle + Postgres (PGlite in tests), Vitest, plain CSS tokens. Run every command on **Node 22** (`source ~/.nvm/nvm.sh && nvm use 22`).

**Spec:** `docs/superpowers/specs/2026-12-07-ended-workshop-repeat-request-design.md` (read it first; it wins over this plan).

## Global Constraints

- Worktree `/Users/shellyagarwal/Downloads/rcm-prebook`, branch `feat/ended-workshop-prebook`, stacked on `feat/workshop-page-design-d` (PR #152). Never touch `.env.backend`, production data, or the user's dev server on :3000.
- Commit messages: plain, no `Co-Authored-By` line (user rule). Commit per task.
- The visitor's **phone number** is admin-only: never in any email (host, team copy), draft, `mailto:`, host list, public HTML, analytics, or log.
- Nothing is mailed to the typed address except the one-time code. A request reaches the host only after `verified_at` is set; unverified rows appear in no list, count or limit.
- Design rules (skill `rang-rajasthan-design`): DM Sans, tokens only (no hex), sizes from the type scale (dialog title 22px, card title 13px 600, body 12px, labels 10px 700 caps, inputs 13px), light and dark from tokens, check 390 / ~820 / 1280px.
- Copy is fixed by the spec: button and dialog title "Pre-book the next one"; choices "Run it again" / "When is the next one?"; "Nothing is reserved yet."; "Only Craftofy sees this. It is never sent to the host."
- Existing code to reuse, not copy: `BookingDialog` dialog pattern, `HostWorkshopButton` code-step UX, `hostEmailFor` / `teamRecipients`, `createLimiter`, `Toast`, `.admin-table`, `.status-pill`, `.requests-block`, `normalizePhone` / `PHONE_PATTERN` / `PHONE_HINT` (`src/lib/phone.ts`).
- Phone-bar breakpoint: the existing bars use 760px (taped) and 700px (current); the new bar uses **760px for all four designs** (ruling: the spec's "900px" does not match the site; an ended page has no other bar, so one value is safe).

## Review Focus

1. A double click or retry creates one row and one host email (tested in Task 3).
2. The phone number appears in no email body, draft, `mailto:` or host-facing object (Tasks 3, 5, 7).
3. An unconfirmed request never reaches the host and is invisible to lists, counts and limits (Task 3).
4. Host mail failing keeps the row as `not_sent`; the code mail failing stores nothing and answers 503 (Task 3).
5. Only ended, `APPROVED` listings accept a request; an online class with no `endsOn` never ends, so it answers 409 (Task 3).
6. Names with line breaks cannot inject mail headers or extra body lines (Task 3).

---

### Task 1: Table, migration, shared constants

**Files:**
- Modify: `src/db/schema.ts` (add `workshopRepeatRequests` after `workshopRequests`)
- Create: `drizzle/0041_repeat_requests.sql` (+ journal and snapshot, generated)
- Create: `src/lib/repeat-requests-shared.ts` (client-safe)
- Test: `tests/repeat-requests-shared.test.ts`

**Interfaces:**
- Produces (`repeat-requests-shared.ts`): `export const REPEAT_KINDS = ['again','next'] as const; export type RepeatKind = (typeof REPEAT_KINDS)[number]; export type MailState = 'sent'|'sent_to_team'|'not_sent'; export const MAX_NAME = 80, MAX_EMAIL = 254, MAX_MESSAGE = 500; export const KIND_ASKED: Record<RepeatKind,string>` (`again` → "Run it again", `next` → "When is the next one?"); `export type RepeatRequest = { id: string; createdAt: string; workshopId: string; workshopTitle: string; kind: RepeatKind; name: string; email: string; message: string|null; mailState: MailState; closedAt: string|null }` (no phone); `export type AdminRepeatRequest = RepeatRequest & { phone: string|null }`; `export const needsPassOn = (r: Pick<RepeatRequest,'mailState'|'closedAt'>) => boolean` (true when `mailState !== 'sent'` and not closed); `export function summarizeByWorkshop(rows: RepeatRequest[]): { workshopId: string; workshopTitle: string; again: number; next: number; latest: string }[]` (open rows only, sorted by again+next desc, ties by latest desc).
- Table columns as in the spec's "What gets saved" table: `id uuid pk default random`, `created_at`, `workshop_id text`, `workshop_title text`, `kind text` (check `again|next`), `name`, `email`, `phone text null`, `message text null`, `verified_at timestamptz null`, `code_hash text null`, `code_expires_at timestamptz null`, `code_attempts int default 0`, `code_sent_at timestamptz null`, `code_sends int default 0`, `mail_state text default 'not_sent'` (check three values), `closed_at timestamptz null`. Indexes: `(workshop_id, created_at)`, `(email, created_at)`.

- [ ] **Step 1: Write tests** in `tests/repeat-requests-shared.test.ts`: `needsPassOn` is false for `sent`, true for `sent_to_team` and `not_sent`, false once `closedAt` is set; `summarizeByWorkshop` counts `again` and `next` per workshop, skips closed rows, orders by total then latest.
- [ ] **Step 2: Run** `npx vitest run tests/repeat-requests-shared.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `repeat-requests-shared.ts` and the table in `schema.ts` (same style as `trendDigests`).
- [ ] **Step 4: Generate the migration** `npx drizzle-kit generate --name repeat_requests`; confirm it is `0041_*` and only creates the new table and indexes (if production has moved on, `git fetch` and use the next free number).
- [ ] **Step 5: Run** the test → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 6: Commit** `git add -A && git commit -m "Repeat requests: table, migration and shared types"`.

### Task 2: Share the email-code logic

**Files:**
- Create: `src/lib/email-code.ts`
- Modify: `src/lib/workshop-requests.ts` (use the shared module; no behaviour change)
- Test: existing `tests/workshop-requests.test.ts` must stay green; add `tests/email-code.test.ts`

**Interfaces:**
- Produces: `export const CODE_TTL_MS = 10*60_000, MAX_CODE_TRIES = 5, MAX_CODE_SENDS = 5, RESEND_AFTER_MS = 60_000; export const UNVERIFIED_KEEP_MS = 24*60*60_000; export function newCode(): string` (6 digits, `randomInt`, zero-padded); `export function hashCode(id: string, code: string): string` (HMAC-SHA256 with `NEXTAUTH_SECRET`, throws if unset, same input string `${id}:${code}` as today); `export function codeMatches(id: string, given: string, hash: string): boolean` (timing-safe); `export const isUuid = (v: unknown): v is string`.
- `workshop-requests.ts` keeps re-exporting `CODE_TTL_MS, MAX_CODE_TRIES, MAX_CODE_SENDS, RESEND_AFTER_MS` (tests and `HostWorkshopButton` may import them).

- [ ] **Step 1: Write** `tests/email-code.test.ts`: `newCode()` matches `/^\d{6}$/`; `hashCode` is stable for the same id and code and differs for another id; `codeMatches` true for the right code, false for a wrong one; `hashCode` throws when `NEXTAUTH_SECRET` is unset.
- [ ] **Step 2: Run** it → FAIL. **Step 3: Implement** `email-code.ts` by moving the existing definitions out of `workshop-requests.ts` (lines ~168-185 and the compare at ~229) and importing them back. **Step 4: Run** `npx vitest run tests/email-code.test.ts tests/workshop-requests.test.ts` → all PASS.
- [ ] **Step 5: Commit** `"Move the emailed-code helpers into a shared module"`.

### Task 3: Core lib `repeat-requests.ts`

**Files:**
- Create: `src/lib/repeat-requests.ts`
- Modify: `src/lib/engagement-limits.ts` (three limiters, see Task 4); `src/lib/workshop-bookings.ts` (see below)
- Test: `tests/repeat-requests.test.ts`

**Interfaces (all in `repeat-requests.ts`, server-only):**
- `createRepeatRequest(input: unknown): Promise<{ id: string; needsCode: boolean }>`
- `resendRepeatRequestCode(id: unknown): Promise<void>`
- `verifyRepeatRequestCode(id: unknown, code: unknown): Promise<{ justConfirmed: boolean; mailState: MailState }>`
- `repeatRequestMail(r: { name: string; email: string; kind: RepeatKind; message: string|null }, w: { title: string; id: string }, origin?: string): { subject: string; text: string }` (pure; takes no phone so it cannot leak one)
- `listRepeatRequestsAdmin(): Promise<AdminRepeatRequest[]>` (verified only, newest first; runs `purgeOldRepeatRequests()` first)
- `listRepeatRequestsFor(workshopId: string): Promise<RepeatRequest[]>` (verified, not closed, newest first; selects no phone column)
- `setRepeatRequestClosed(id: unknown, closed: boolean): Promise<AdminRepeatRequest>`
- `purgeOldRepeatRequests(): Promise<void>` (deletes rows older than 12 months and unverified rows older than 24 h)
- Modify `listWorkshopBookings` result type to `WorkshopBookings = { workshop; bookings; repeatRequests: RepeatRequest[] }`, filled with `listRepeatRequestsFor(workshopId)` after the existing ownership check (one ownership rule, no copy).

**Rules the code must implement (spec "endpoint" section):** validate name (1-80, no links, one line), email (valid, ≤254, lower-cased), `kind`, message (≤500, no links), phone via `normalizePhone` (optional; invalid → 400 with `PHONE_HINT`); load the workshop (404 unknown/not `APPROVED`; 409 "This workshop has not ended yet." when `isCurrent(w)`); honeypot is handled in the route; duplicate = a verified row with the same email, workshop and kind in the last 24 h → return `{ id, needsCode: false }` and store nothing; caps counted from the table (429 "Too many requests."): verified rows per workshop in 24 h ≥ 20; verified rows per email and workshop in 24 h ≥ 2; any rows per email in 24 h ≥ 3; save the row unverified, then issue the code (mail `Your Craftofy verification code`, same wording pattern as `HostWorkshopButton`'s flow; use `otpSender()`, `contactEmail()`); if mail is not configured or sending fails, delete the row and throw `ApiError(503, 'We could not send the code right now. Please try again in a few minutes.')`. Resend and verify mirror `resendWorkshopRequestCode` / `verifyWorkshopRequestCode` using `email-code.ts` constants and messages. On the one call that confirms: set `verified_at`, clear code fields, resolve the recipient with `hostEmailFor(workshopId)` else `teamRecipients()`, send `repeatRequestMail(...)` with `replyTo = row.email`, set `mail_state` to `sent` / `sent_to_team` / `not_sent` (never throw to the visitor). Strip line breaks from every value used in a subject or one-line field.

- [ ] **Step 1: Write failing tests** in `tests/repeat-requests.test.ts` (PGlite via `tests/helpers/testdb`; set `process.env.NEXTAUTH_SECRET`; capture mail with `setMailSenderForTests`; use an ended fixture workshop and an upcoming one, create them by updating a fixture workshop's dates). Cases, each its own `it`: (a) create returns `needsCode: true`, saves an unverified row and sends exactly one code mail to the typed address; (b) wrong code → 400, five wrong → 429; (c) correct code → `justConfirmed`, host mail sent to `hostEmailFor`, `Reply-To` is the visitor, `mailState 'sent'`; verifying again sends no second mail; (d) host has no address → mail goes to team recipients, state `sent_to_team`; no recipients or mail send throws → state `not_sent`, row kept, no throw; (e) mail not configured on create → 503 and no row stored; (f) duplicate of a verified request inside 24 h → `needsCode: false`, no new row, no mail; (g) an unverified row is absent from `listRepeatRequestsAdmin`, `listRepeatRequestsFor` and from the per-workshop cap; (h) caps: the 21st verified request for a workshop → 429; third request for one email in a day → 429; (i) upcoming workshop → 409; draft or archived or unknown → 404; an online class (`kind 'class'`, no `endsOn`) → 409; (j) phone: stored normalized, invalid phone → 400; **no sent mail body, subject or header contains the phone digits**, and `listRepeatRequestsFor(...)` rows have no `phone` key while `listRepeatRequestsAdmin()` rows have it; (k) a name `"A\r\nBcc: x@y.z"` produces a subject and body with no raw line break from the name; links in name or message → 400; (l) `setRepeatRequestClosed` sets and clears `closedAt` and a closed row leaves `listRepeatRequestsFor`; (m) `listWorkshopBookings` for a seller who does not own the workshop is `undefined` and for the owner includes `repeatRequests`.
- [ ] **Step 2: Run** `npx vitest run tests/repeat-requests.test.ts` → FAIL.
- [ ] **Step 3: Implement** `repeat-requests.ts` and the `workshop-bookings.ts` change per the rules above.
- [ ] **Step 4: Run** the file → PASS; run `tests/workshop-bookings*.test.ts` (existing) → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `"Repeat requests: core rules, code confirmation and host email"`.

### Task 4: API routes and limiters

**Files:**
- Create: `src/app/api/repeat-requests/route.ts` (POST), `.../verify/route.ts` (POST), `.../resend/route.ts` (POST), `.../[id]/route.ts` (PATCH)
- Modify: `src/lib/engagement-limits.ts`
- Test: `tests/repeat-requests-api.test.ts`

**Interfaces:**
- Add to `engagement-limits.ts` (and to `resetLimitersForTests`): `export let repeatRequestLimiter = createLimiter(5, 3_600_000)` (per IP, POST), `export let repeatAnonLimiter = createLimiter(100, 3_600_000)` (key `'all'`, POST), `export let repeatVerifyLimiter = createLimiter(30, 3_600_000)` (per IP, verify and resend).
- `POST /api/repeat-requests` → 201 `{ ok: true, id, needsCode }`; hidden field `companyWebsite` filled → 201 `{ ok: true }` and nothing stored; limiter miss → 429 `Too many requests.`. `verify` body `{ id, code }` → `{ ok: true }`; `resend` body `{ id }` → `{ ok: true }`. `PATCH /[id]` body `{ closed: boolean }`, `requireAdmin(await auth())`, returns the updated admin row. Copy the route shape of `src/app/api/workshop-requests/{route,verify/route,resend/route}.ts` and `[id]/status/route.ts`; `export const dynamic = 'force-dynamic'`.

- [ ] **Step 1: Write failing tests** (pattern of `tests/listing-requests-api.test.ts`, mock `@/auth`): POST valid → 201 with `needsCode: true`; honeypot → 201, no row; sixth POST from one IP in an hour → 429; verify with a wrong code → 400, right code → 200; PATCH without a session → 401/403, as a seller → 403, as admin → 200 and toggles `closedAt`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the routes and limiters. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Repeat requests: API routes and limits"`.

### Task 5: Draft editor (reusable)

**Files:**
- Create: `src/lib/mail-drafts.ts`, `src/components/MailDraftDialog.tsx`, `src/components/MailDraftDialog.css`
- Test: `tests/mail-drafts.test.ts`, `tests/mail-draft-dialog.test.tsx`

**Interfaces:**
- `mail-drafts.ts` (pure, client-safe): `export const MAILTO_BODY_MAX = 1500; export function buildMailto(d: { to: string; subject: string; body: string }): string` (`mailto:<to>?subject=…&body=…`, URL-encoded, line breaks as `%0D%0A`, body cut at `MAILTO_BODY_MAX`); `export type DraftTemplate = { id: string; label: string; body: string }`; `export function replyTemplates(p: { firstName: string; title: string; kind: RepeatKind }): { templates: DraftTemplate[]; initial: string }` (ids `date`, `nodate`; texts exactly as in the spec; `initial` is `date` for `again`, `nodate` for `next`); `export function passOnDraft(p: { hostName: string; title: string; name: string; email: string; kind: RepeatKind; message: string|null }): { subject: string; body: string }` (spec "Use 2" wording; takes no phone).
- `MailDraftDialog` (client): `({ open, onClose, title, context, to, toEditable, subject, templates, initialTemplate }: { open: boolean; onClose: () => void; title: string; context?: string; to: string; toEditable?: boolean; subject: string; templates: DraftTemplate[]; initialTemplate?: string })`. Native `<dialog>` with `showModal()` like `BookingDialog`; chips only when `templates.length > 1` (buttons with `aria-pressed`); editable subject and message textarea (plain text); **Open in my email app** (an `<a href={buildMailto(...)}>` built from the current fields); **Copy text** (`navigator.clipboard.writeText`, then a Toast "Copied"); the note "This opens in your own email app, where you can still change anything and send it yourself. Craftofy does not send it for you."; sends nothing to the server.

- [ ] **Step 1: Write failing tests**: `buildMailto` encodes spaces, `&`, quotes, uses `%0D%0A`, and truncates a 5000-char body to `MAILTO_BODY_MAX`; `replyTemplates` text contains the first name and the quoted title and `initial` follows the kind; `passOnDraft` output never contains a phone-like digit run when given a message that has none (and its parameter type has no `phone`); the dialog renders chips for two templates and none for one, shows the note, and its link `href` starts `mailto:` (use `renderToStaticMarkup` with `open` true and a stubbed `showModal` if needed, as other dialog tests in `tests/` do).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the three files (CSS with tokens only: reuse the `dialog` and `.dialog-head` rules from `globals.css`; chips like `.admin-tabs a`). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Reusable mail draft dialog"`.

### Task 6: Visitor UI in all four designs

**Files:**
- Create: `src/components/PreBookButton.tsx`, `src/components/class/EndedActions.tsx`, `src/components/class/EndedActions.css`
- Modify: `src/components/class/CraftDetail.tsx`, `ClassDetail.tsx`, `CraftDetailTaped.tsx`, `ClassDetailTaped.tsx` (ended branch only); `src/lib/ga-events.ts` (+ `gaPreBook`)
- Test: `tests/ended-actions.test.tsx`, `tests/prebook-button.test.tsx`, `tests/ended-actions-css.test.ts`

**Interfaces:**
- `EndedActions({ w, share }: { w: Pick<Workshop,'id'|'title'|'kind'|'mode'>; share?: React.ReactNode })` (server-safe): `<div className="ended-actions"><PreBookButton workshopId={w.id} title={w.title} /> {share && <div className="share-slot">{share}</div>}</div>`.
- `PreBookButton({ workshopId, title }: { workshopId: string; title: string })` (client). A button "Pre-book the next one" (`gaPreBook('open', …)` on click) opens a native `<dialog className="prebook">`. Steps held in state `form | code | sent`. Form fields and copy exactly as the spec's "The dialog" section (choice cards as `button`s with `aria-pressed`, default "Run it again"; name, email, optional phone with `pattern={PHONE_PATTERN} title={PHONE_HINT}`, optional message; hidden honeypot input `companyWebsite`; **Continue** posts `/api/repeat-requests`; `needsCode: false` jumps to `sent`). Code step: copy and controls as the spec ("Confirm your email": 6-digit input like `HostWorkshopButton`'s, **Confirm and send to host**, **Resend code** with a 60 s countdown, **Back** at top-left returns to the form keeping every value). Sent step: "Request sent", the kind line, "The host can reply to <email>.", **See upcoming workshops** (link `/workshops`) and **Close**. Errors inline with `submitErrorMessage`. GA: `gaPreBook(step: 'open'|'send'|'confirm', p: { workshopId: string; kind?: RepeatKind; placement?: 'bar'|'hero' })` sending `repeat_open` / `repeat_send` / `repeat_confirm` with `workshop_id` (+ `kind`) and nothing personal.
- Integration: in each component's `ended` branch replace the existing `<div className="share-slot">{share}</div>` for ended pages with `<EndedActions w={w} share={share} />` (CraftDetail line ~87, ClassDetail `.cd-actions` ended case ~91-94, CraftDetailTaped line 65, ClassDetailTaped line 75). Read each file's ended markup first and keep the layout otherwise unchanged; upcoming pages must be byte-identical.
- CSS (`EndedActions.css`, imported by `EndedActions.tsx`): `.ended-actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 14px }` with `.share-slot` margin reset; at `@media (max-width: 760px)` the bar is fixed to the bottom (copy `.ct-actions` bar rules: `position: fixed; left:0; right:0; bottom:0; z-index:20; padding: 12px 16px calc(12px + env(safe-area-inset-bottom)); border-top: 1px solid var(--line); background: var(--paper)`), Share first (outline) and the button `flex: 1`; `body:has(.ended-actions) { padding-bottom: calc(73px + env(safe-area-inset-bottom)) }`; inside `.ct` (taped hero on green) the desktop button uses the taped light-on-green treatment (`--haveli-ink` fill, `--haveli` text), elsewhere `.button.primary`; dialog `dialog.prebook` is centered (native), and at ≤760px a bottom sheet (`margin: auto 0 0; width: 100%; max-width: none; border-radius: 12px 12px 0 0`).

- [ ] **Step 1: Write failing tests**: (`ended-actions.test.tsx`) for each of the four components with `ended` true the markup contains "Pre-book the next one" and exactly one `share-slot`; with `ended` false it contains neither `ended-actions` nor "Pre-book"; with no `share` node the button is still there. (`prebook-button.test.tsx`, jsdom if the repo already uses it, else test the exported pure helpers) the form shows phone hint text and a hidden `companyWebsite` input; the code step shows a Back control. (`ended-actions-css.test.ts`) pattern of `tests/craft-detail-taped-css.test.ts`: every `font-size` in `EndedActions.css` is in the site scale (9, 10, 11, 12, 13, 14, 18, 22px) and the file contains no `#` hex colour.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the components, CSS and GA helper. **Step 4: Run** the three tests plus the existing `tests/craft-detail*.test.tsx`, `tests/class-detail*.test.tsx`, `tests/workshop-design-page.test.tsx` → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `"Ended pages: Pre-book the next one, with email confirmation"`.

### Task 7: Admin tab, overview block, host list

**Files:**
- Create: `src/app/dashboard/repeat-requests/page.tsx`, `src/components/RepeatRequestsAdmin.tsx`, `src/components/RepeatRequestsHost.tsx`
- Modify: `src/components/AdminTabs.tsx` (add `{ href: '/dashboard/repeat-requests', label: 'Repeat requests' }` after "Workshop requests"), `src/components/RequestsOverview.tsx`, `src/app/dashboard/requests/page.tsx`, `src/app/dashboard/workshops/[id]/bookings/page.tsx`
- Test: `tests/repeat-requests-admin.test.tsx`, add to `tests/dashboard-tabs*.test.*` if such a test lists tab labels

**Interfaces:**
- `RepeatRequestsAdmin({ rows, hostEmails }: { rows: AdminRepeatRequest[]; hostEmails: Record<string, string|null> })` (client): "By workshop" table from `summarizeByWorkshop` with a **View requests** button that filters the list; "All requests" table (received IST, workshop, visitor name + mailto email + phone line when present, asked via `KIND_ASKED`, message, host-email pill `Sent to host` / `Sent to team only` / `Email not sent` / `Closed` using `.status-pill` (add `.status-pill.closed` neutral if missing), **Pass on to host** only when `needsPassOn(row)` (opens `MailDraftDialog` with `to = hostEmails[row.workshopId] ?? ''`, `toEditable = !hostEmail`, `passOnDraft(...)`, one template), **Mark closed** / **Reopen** (`PATCH /api/repeat-requests/<id>` then `router.refresh()`, errors via `Toast`)). Show the latest 50 with a **Show more** button.
- Page `dashboard/repeat-requests/page.tsx`: `requireAdminPage()`, `listRepeatRequestsAdmin()`, `hostEmails` from `hostEmailFor` for each distinct workshop id of rows where `needsPassOn(row)`; crumbs and `page-head` like `workshop-requests/page.tsx`.
- `RequestsOverview` gains an optional `repeats?: AdminRepeatRequest[]` prop: a "Repeat requests" block (same `Block` look, `PREVIEW` rows, each "workshop · name asked to run it again / for the next date · date" + pill, "and N more: open the Repeat requests tab…"), and, above everything, a red notice `role="status"` when any row `needsPassOn`: "N repeat requests did not reach their host. Email not sent: X · Sent to team only: Y" with link "Open Repeat requests to pass them on" (`/dashboard/repeat-requests`). No phone anywhere in the overview.
- Host: `RepeatRequestsHost({ rows, workshopTitle }: { rows: RepeatRequest[]; workshopTitle: string })` (client): section "Asked for another run" with count, one-line explanation, table (received, name, email mailto, asked, message, **Reply by email** → `MailDraftDialog` with `replyTemplates(...)`, `to` read-only = the visitor's email, subject `Re: <title>`). Shown on the Bookings page under Reservations only when `repeatRequests.length > 0`; header line adds "N people asked for another run." The host page passes only `RepeatRequest` (no phone) to the client component.

- [ ] **Step 1: Write failing tests**: admin tab list includes "Repeat requests" after "Workshop requests"; `renderToStaticMarkup(<RepeatRequestsAdmin …/>)` shows the phone for a row that has one, shows **Pass on to host** only on the `not_sent` and `sent_to_team` rows, and "Mark closed"; `RequestsOverview` with flagged rows shows the notice text with correct counts and with none shows no notice, and its markup never contains the phone digits; `RepeatRequestsHost` markup contains no phone and has **Reply by email** per row; the Bookings page data function (`listWorkshopBookings`) used by the page keeps `repeatRequests` free of a `phone` key (already covered in Task 3, assert again at the component boundary).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `"Repeat requests: admin tab, overview and host list"`.

### Task 8: Verify end to end, then ship

**Files:** none new (fixes only).

- [ ] **Step 1:** `npx tsc --noEmit` and `npx vitest run` (whole suite, Node 22). Expected: all green; if an unrelated test fails, check it also fails on `feat/workshop-page-design-d` before touching it and report it.
- [ ] **Step 2: Migrate the local DB** (`.env.local`, local `rr-postgres` on :5434 only): `npm run db:migrate`. Start a second dev server from this worktree on port 3100 (`npx next dev -p 3100`); leave :3000 alone.
- [ ] **Step 3: Look at it** with Playwright from node (`NODE_PATH=/Users/shellyagarwal/Downloads/rcm-design-d/node_modules`), on sample listings only (dummy `w990002` ended in-person, `w5` ended online class): ended page at 1280, ~820 and 390px in light and dark, in both designs (flip the local `workshop_design` setting briefly and restore it to `taped`): desktop buttons in the hero, phone fixed bar with Share once, dialog centered on desktop and a bottom sheet on phone, code step with Back; take the code from the mail sender log or the DB-free test path (set a local `setMailSenderForTests`-style capture by reading the row's mail in dev output; if dev mail is unconfigured the form shows the 503 message, which is expected and noted). Check the admin tab and the Bookings page with a minted admin session cookie (as done for earlier checks). Fix anything off.
- [ ] **Step 4:** stop the :3100 server; push `feat/ended-workshop-prebook`; open a PR **against `feat/workshop-page-design-d`** (stacked; retarget to `production` once #152 merges) with a plain description, screenshots on a `screenshots/pr-<n>` branch only if asked. No attribution lines.
- [ ] **Step 5:** save a memory note about the stacked PR and the worktree `rcm-prebook` to remove after merge.
