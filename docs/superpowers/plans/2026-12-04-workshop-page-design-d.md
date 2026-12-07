# Workshop Page Design D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new in-person listing page (design D, "taped haveli") that admins preview on the live site and then publish for everyone with one site-wide switch on `/dashboard/workshops`.

**Architecture:** A site setting in `app_settings` (`workshop_design`, `current` | `taped`, default `current`) plus an admin-only preview cookie decide, per request, whether `/workshops/[slug]` renders the existing `CraftDetail` or the new `CraftDetailTaped`. The dashboard gets a small panel to preview, publish and switch back. Everything on the new page comes from existing `Workshop` fields.

**Tech Stack:** Next.js 16.4.6 (app router; read `node_modules/next/dist/docs/` before using a Next API), React server + client components, Drizzle on Postgres, Vitest 5 (`renderToStaticMarkup`, `tests/helpers/testdb`), plain CSS with tokens in `src/app/globals.css`.

**Spec:** `docs/superpowers/specs/2026-12-04-workshop-page-design-d-design.md`. Visual reference: canvas https://claude.ai/artifact/QxJGAJhRWRPGNopztVpmTZ, column D (`Taped.dc.html`, `Yoga.dc.html`; local copies in the session scratchpad are not in the repo, so read the canvas).

## Global Constraints

- Run every command on Node 22: prefix with `source ~/.nvm/nvm.sh && nvm use 22 &&` (the shell default is 18).
- Work in the worktree `/Users/shellyagarwal/Downloads/rcm-design-d`, branch `feat/workshop-page-design-d`; PR base is `production`.
- Commit messages: conventional prefix, plain text, **no `Co-Authored-By` line**.
- Rang Rajasthan design skill (`.claude/skills/rang-rajasthan-design/SKILL.md`): DM Sans only via `var(--font-sans)` / `var(--font-display)`; tokens only, no hex in component CSS; type scale: h1 `500 clamp(30px, 4vw, 44px)/1.1 var(--font-display)` letter-spacing -1px; section h2 `500 clamp(22px, 2.4vw, 26px)/1.2 var(--font-display)`; card title `500 18px var(--font-display)`; lead 14px / 1.8 `--muted-2`; body 12px / 1.6; notes 11px; labels 10px 700 letter-spacing 1px; eyebrow 9px 700 letter-spacing 2px; price 22px; buttons `.button` 12px 600.
- Nothing on the page that the host did not enter or that is not derived from it. No per-item icons, no captions, no durations, no sample copy.
- Fail closed: any error reading the setting or the preview means `current`.
- `prefers-reduced-motion: reduce` turns every animation and transition of the new page off.
- Applies to every kind `CraftDetail` renders today (workshop, meetup, popup, market). Online classes unchanged.
- New decoration colours are fixed tokens, **not** added to `src/lib/themes/`.

## Review Focus

- A signed-out visitor, customer, seller or deactivated admin holding the preview cookie gets `current` (Task 2 test).
- A stored setting value that is not `current` or `taped` (or a DB error) reads as `current` (Task 1 test).
- A listing with 4+ photos stacks only the first three; the viewer opened from the front photo still pages through all of them (Task 3 test).
- Two "makes" with the same title both render (keys by index, not title) (Task 4 test).
- A very long title, venue or unbroken word does not push the page wider than 390px (Task 4 CSS contract: `overflow-wrap: anywhere` on h1, lead and fact values; Task 7 manual check).

## File Structure

| File | Responsibility |
|---|---|
| `src/lib/workshop-design.ts` (create) | The setting: type, read, cached read, save, and the pure `chooseDesign` rule. No Next imports. |
| `src/lib/workshop-design-request.ts` (create) | `designForRequest()`: reads the cookie and session for this request, calls `chooseDesign`. |
| `src/app/api/admin/settings/workshop-design/route.ts` (create) | GET / PUT the setting (admin). Mirrors `api/admin/settings/share`. |
| `src/app/api/admin/workshop-design/preview/route.ts` (create) | POST / DELETE the preview cookie (admin). Mirrors `api/admin/themes/preview`. |
| `src/components/class/PhotoStack.tsx` (create, client) | Taped polaroid stack, swap on click / keyboard, opens `PhotoViewer`. |
| `src/components/class/CraftDetailTaped.tsx` + `.css` (create) | The design D page. |
| `src/app/globals.css` (modify) | Seven fixed tokens, light + both dark blocks. |
| `src/components/DesignPreviewBar.tsx` (create, client) | "Previewing the new design" bar with Stop preview. |
| `src/app/workshops/[slug]/page.tsx`, `src/app/dashboard/workshops/[id]/page.tsx` (modify) | Pick the component. |
| `src/components/WorkshopDesignAdmin.tsx` (create, client) + `src/app/dashboard/workshops/page.tsx` (modify) | Dashboard panel. |

---

### Task 1: The site setting and its admin API

**Files:**
- Create: `src/lib/workshop-design.ts`, `src/app/api/admin/settings/workshop-design/route.ts`
- Test: `tests/workshop-design-setting.test.ts`

**Interfaces:**
- Produces:
  - `type WorkshopDesign = 'current' | 'taped'`
  - `WORKSHOP_DESIGNS: readonly WorkshopDesign[]` = `['current', 'taped']`
  - `DEFAULT_WORKSHOP_DESIGN: WorkshopDesign` = `'current'`
  - `getWorkshopDesignSetting(): Promise<{ design: WorkshopDesign }>` (uncached; unknown stored value reads as `current`)
  - `liveWorkshopDesign(): Promise<WorkshopDesign>` (15 s in-memory cache, any error returns `'current'`)
  - `clearWorkshopDesignCache(): void`
  - `saveWorkshopDesign(input: unknown, actorEmail: string): Promise<{ design: WorkshopDesign }>` (400 via `bad` / `oneOf` for anything else; upserts key `workshop_design`; clears cache)
  - Route `GET` / `PUT /api/admin/settings/workshop-design`, admin only, `cache-control: no-store`, body `{ design }`.

- [ ] **Step 1: Write the failing test** `tests/workshop-design-setting.test.ts`, modelled on `tests/share-settings.test.tsx` (same `authMock`, `resetTestDb`, `clearWorkshopDesignCache()` in `beforeEach`):
  - `it('starts as current')`: `DEFAULT_WORKSHOP_DESIGN === 'current'`, `getWorkshopDesignSetting()` resolves `{ design: 'current' }`.
  - `it('saves taped and current, rejects anything else with 400')`: both values round-trip; `{ design: 'new' }`, `{ design: true }`, `{}`, `'x'` reject `{ status: 400 }`.
  - `it('a stored unknown value reads as current')`: insert `{ key: 'workshop_design', value: { design: 'fancy' } }`, expect `current`.
  - `it('liveWorkshopDesign returns current when the read throws')`: `vi.spyOn` the db module's `getDb` to throw once, expect `'current'`.
  - `it('saving clears the cache')`: `liveWorkshopDesign()` → `current`; save `taped`; `liveWorkshopDesign()` → `taped`.
  - `it('the route is admin only')`: GET and PUT as `null`, `customer`, `seller` reject with 401/403 (match what `requireAdmin` returns in the share test); as admin PUT `{ design: 'taped' }` returns 200 `{ design: 'taped' }` with `cache-control: no-store`.

- [ ] **Step 2: Run it and see it fail**
  Run: `npx vitest run tests/workshop-design-setting.test.ts`
  Expected: FAIL, cannot resolve `@/lib/workshop-design`.

- [ ] **Step 3: Implement** both files, copying the shape of `src/lib/share-settings.ts` and `src/app/api/admin/settings/share/route.ts`. The route calls no `revalidatePath` (the workshop page is `force-dynamic`).

- [ ] **Step 4: Run it and see it pass**
  Run: `npx vitest run tests/workshop-design-setting.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/workshop-design.ts src/app/api/admin/settings/workshop-design tests/workshop-design-setting.test.ts && git commit -m "feat: site setting for the workshop page design"`

---

### Task 2: Admin preview cookie and the per-request choice

**Files:**
- Modify: `src/lib/workshop-design.ts`
- Create: `src/lib/workshop-design-request.ts`, `src/app/api/admin/workshop-design/preview/route.ts`
- Test: `tests/workshop-design-choice.test.ts`

**Interfaces:**
- Consumes: `WorkshopDesign`, `liveWorkshopDesign()` (Task 1); `AppSession` from `@/lib/authz`.
- Produces:
  - `DESIGN_PREVIEW_COOKIE = 'rr_workshop_design_preview'` (in `workshop-design.ts`)
  - `chooseDesign(live: WorkshopDesign, cookie: string | undefined, session: AppSession): { design: WorkshopDesign; previewing: boolean }`: `live === 'taped'` → `{ taped, false }`; else cookie `=== 'taped'` and `session.user.role === 'admin'` and `active !== false` → `{ taped, true }`; else `{ current, false }`.
  - `designForRequest(): Promise<{ design: WorkshopDesign; previewing: boolean }>` (wrapped in React `cache`; reads `(await cookies()).get(DESIGN_PREVIEW_COOKIE)` and `auth()` like `previewId()` in `src/lib/themes/render.ts`; any throw → `{ current, false }`).
  - Route `POST` (sets `rr_workshop_design_preview=taped; Path=/; HttpOnly; SameSite=lax` plus `; Secure` on https) and `DELETE` (same with `Max-Age=0`), both admin only, `no-store`.

- [ ] **Step 1: Write the failing test** `tests/workshop-design-choice.test.ts`:
  - `it.each` truth table on `chooseDesign`:
    | live | cookie | session | expect |
    |---|---|---|---|
    | taped | undefined | null | `{ design: 'taped', previewing: false }` |
    | current | undefined | admin | `{ current, false }` |
    | current | 'taped' | admin | `{ taped, true }` |
    | current | 'taped' | admin `active: false` | `{ current, false }` |
    | current | 'taped' | seller | `{ current, false }` |
    | current | 'taped' | customer | `{ current, false }` |
    | current | 'taped' | null | `{ current, false }` |
    | current | 'yes' | admin | `{ current, false }` |
    | taped | 'taped' | admin | `{ taped, false }` |
  - `it('preview route is admin only and sets / clears the cookie')`: POST and DELETE as null / seller → 401/403; as admin POST on `https://x/...` → `set-cookie` contains `rr_workshop_design_preview=taped`, `HttpOnly`, `SameSite=lax`, `Secure`; on `http://x/...` no `Secure`; DELETE → contains `Max-Age=0`.

- [ ] **Step 2: Run it and see it fail**
  Run: `npx vitest run tests/workshop-design-choice.test.ts` → FAIL, `chooseDesign` not exported.

- [ ] **Step 3: Implement** `chooseDesign` + constant, `designForRequest`, and the route.

- [ ] **Step 4: Run it and see it pass**
  Run: `npx vitest run tests/workshop-design-choice.test.ts tests/workshop-design-setting.test.ts` → PASS.

- [ ] **Step 5: Commit**
  `git commit -m "feat: admin-only preview of the new workshop page design"` (add the three files and the test).

---

### Task 3: Photo stack (client)

**Files:**
- Create: `src/components/class/PhotoStack.tsx` (styles live in `CraftDetailTaped.css`, Task 4)
- Test: `tests/photo-stack.test.tsx`

**Interfaces:**
- Consumes: `PhotoViewer({ images, start, label, onClose })` from `@/components/PhotoButton`.
- Produces: `PhotoStack({ images, title }: { images: string[]; title: string })`, `'use client'`. Renders nothing when `images` is empty (the page shows the illustration instead).

Markup contract (used by Task 4 CSS and by the tests):
- Wrapper `<div class="ct-stack" data-count={n}>` where `n = min(images.length, 3)`, with a decorative `<div class="ct-arch" aria-hidden="true">`.
- For each of the first `n` photos, a `<button type="button" class="ct-photo" data-slot="front|back|back2">` with `aria-label`:
  - front: `"{title}, photo {i+1} of {images.length}. Open photo"`; click opens `PhotoViewer` with `images` (all of them) and `start={i}`.
  - back: `"Bring photo {i+1} of {images.length} to the front"`; click makes it the front (state `front: number`).
  - inside: `<span class="ct-tape" aria-hidden="true">` and `<img src alt="{title}, photo {i+1} of {images.length}" loading="lazy">` (first photo `loading="eager"`).
- Slot order after a swap: chosen → `front`, previous front → `back`, the remaining one → `back2`.

- [ ] **Step 1: Write the failing test** with `renderToStaticMarkup`:
  - `it('renders nothing with no photos')` → `''`.
  - `it('one photo: one front button, no back')`: one `data-slot="front"`, zero `back`.
  - `it('four photos: stacks the first three, labels count all four')`: three `.ct-photo`; contains `photo 1 of 4`, not `photo 4 of 4`; `data-count="3"`.
  - `it('alt text is title, photo n of N')`.
  - `it('only the first photo loads eagerly')`.

- [ ] **Step 2: Run it and see it fail** (`npx vitest run tests/photo-stack.test.tsx`, cannot resolve module).
- [ ] **Step 3: Implement** with `useState` for the front index and the viewer index.
- [ ] **Step 4: Run it and see it pass.**
- [ ] **Step 5: Commit** `git commit -m "feat: taped photo stack for the new workshop page"`.

---

### Task 4: `CraftDetailTaped` and its tokens

**Files:**
- Create: `src/components/class/CraftDetailTaped.tsx`, `src/components/class/CraftDetailTaped.css`
- Modify: `src/app/globals.css` (token blocks at `:root` line 1, the `@media (prefers-color-scheme: dark)` block at line 74, and `:root[data-theme="dark"]` at line 143)
- Test: `tests/craft-detail-taped.test.tsx`, `tests/craft-detail-taped-css.test.ts`

**Interfaces:**
- Consumes: `PhotoStack` (Task 3); from `CraftDetail.tsx` reuse, do not copy, the helpers by moving them to `src/lib/class-page.ts` and exporting: `KIND`, `fullDate(iso)`, `weekday(iso)`, `initials(name)` (update `CraftDetail.tsx` to import them; its tests must stay green). Also `clock12`, `contactChannels`, `artKind`, `startsIn`, `formatDay`, `money`, `LEVEL_LABEL`, `ReserveButton`, `ClassIllustration`, `ChannelIcon`, `HostProfileLink`, `InstructorBio`, `WorkshopTrackedLink`, `gaWorkshopType`.
- Produces: `CraftDetailTaped({ w, ended, now = new Date(), share }: { w: Workshop; ended: boolean; now?: Date; share?: React.ReactNode })`, same props as `CraftDetail`. Root element `<div class="ct">`.

Tokens (light / dark), added to all three blocks:
`--marigold #e9a23b / #d9973a`, `--leaf #7fae7a / #6f9a6b`, `--rose #c9467a / #c0577f`, `--indigo #3d52a0 / #7183c4`, `--haveli #405746 / #1f2b22`, `--haveli-ink #fffdf9 / #f1ebdd`, `--haveli-soft #e3ebe0 / #b9cdbd`. Tape colours use these with `color-mix(in srgb, var(--marigold) 65%, transparent)` etc.

Structure (class names are the contract for the CSS test):
1. `section.ct-band` (background `--haveli`, text `--haveli-ink`): decorative `.ct-garland` (SVG pattern: rope `--garland-ink` = `color-mix(in srgb, var(--haveli) 70%, black)`, beads `--marigold` / `--orange`, leaf `--leaf`), three `.ct-tassel`, `.ct-frieze` at the foot, all `aria-hidden`.
   Inside: `.ct-hero` grid: text column (`p.ct-eyebrow` = `KIND[w.kind] ?? 'WORKSHOP'` + ` · TOPIC` + ` · CITY` when present, the topic wrapped in `span.ct-squiggle`; `h1#ct-h1`; ended notice exactly as `CraftDetail`; `p.ct-lead` = `w.description`) and media column (`PhotoStack`, or `ClassIllustration` inside one `.ct-photo` frame when `images` is empty).
2. `section.ct-book` (only when `!ended`), overlapping the band by 60px, one tape strip: price (`Free` or `money(w.pricePaise)` + `per person`), seats (`n of N seats left` / `Full`; `.ct-seat` dots when `seats <= 24`, else the existing `.cr-bar` markup), `.ct-actions` holding `ReserveButton` when bookable else the primary channel `WorkshopTrackedLink` (as `CraftDetail`), then the share slot; the no-payment note. When ended, a standalone share slot under the ended notice instead.
3. `section.ct-bento[aria-label="Workshop at a glance"]`: tiles only for data present: `.ct-when` (date tile from `weekday` / `formatDay`, `<time>` line identical to `CraftDetail`, `startsIn` sub-line), `.ct-where` (venue, city link to `/cities/{slug}`, Open in Maps), `.ct-host` (initials avatar, name or `/artists/{slug}` link, `InstructorBio`, `HostProfileLink` and channel icons as in `CraftDetail`), `.ct-for` (level label, languages), `.ct-group` (`{seats} people at most`, `Ages {minAge} and over`).
4. `section.ct-makes` when `w.makes.length`: `h2` "What you will make", one `.ct-note` per item (key = index), `strong` title + optional `p` text. No icon.
5. `section.ct-lists` when included or bring: one `.ct-arch-card` per non-empty list, headings "Included" and "What to bring".

CSS rules (the CSS test pins these):
- h1 `font: 500 clamp(30px, 4vw, 44px) / 1.1 var(--font-display); letter-spacing: -1px; overflow-wrap: anywhere`; `.ct-lead` 14px / 1.8 `overflow-wrap: anywhere`; `.ct h2` `500 clamp(22px, 2.4vw, 26px) / 1.2 var(--font-display)`; `.ct-note strong` `500 18px var(--font-display)`; price 22px; `.ct-label` 10px 700 letter-spacing 1px; `.ct-eyebrow` 9px letter-spacing 2px.
- No `#` colour literals anywhere in `CraftDetailTaped.css`.
- At `max-width: 760px`: bento 2 columns, When / Where / Host span 2; `.ct-actions` becomes the fixed bottom bar exactly like `.cr-actions` in `CraftDetail.css:43`.
- `@media (prefers-reduced-motion: reduce)`: `.ct *` `animation: none; transition: none`.
- Photo stack: front / back positions and the 0.7s `cubic-bezier(.2,.8,.2,1)` swap from the canvas; at most 900px the stack height is capped at `clamp(220px, 42vw, 340px)`.

- [ ] **Step 1: Write the failing render test** `tests/craft-detail-taped.test.tsx`, using the `base` fixture and the `ReserveButton` mock from `tests/craft-detail.test.tsx`:
  - full listing: contains title, `WORKSHOP · BLOCK PRINTING · JAIPUR`, `8 of 12 seats left`, `₹1,200`, `What you will make`, `A cotton tote bag`, `Included`, `What to bring`, `data-reserve`, `Open in Maps`.
  - `kind: 'market'` → `FLEA MARKET ·`; `kind: 'meetup'` → `MEETUP ·`.
  - `type: 'FREE'` → `Free`, no `per person`.
  - `seats: null` → no `seats left`, no `data-reserve`, a link to the WhatsApp channel; no `.ct-group` tile.
  - `booked: 12` → `Full`, no `data-reserve`.
  - `seats: 40, booked: 10` → `cr-bar`, no `ct-seat`.
  - ended → no `ct-book`, contains `This event has ended`.
  - `endsOn: '2026-11-23'` → `to 23 Nov 2026`.
  - `makes: [], included: [], bring: []` → none of the three headings.
  - `makes: [{title:'Tote',text:''},{title:'Tote',text:'b'}]` → `Tote` appears twice.
  - `images: []` → illustration rendered, no `ct-photo` button.
  - Invented-content guard: none of `Poses on`, `Paints on`, `instructor`, `One hour`, `figcaption` appear.
- [ ] **Step 2: Write the failing CSS test** `tests/craft-detail-taped-css.test.ts` with the `rule()` helper from `tests/class-page-type-scale.test.ts`: each size above matches `globals.css`'s `.detail h1`, `.detail .lead`, `.eyebrow`, `.workshop-card h3`, `.detail .price`; `/#[0-9a-f]{3,8}\b/i` does not match the file; the reduced-motion block exists; the seven tokens exist in all three `globals.css` blocks.
- [ ] **Step 3: Run both and see them fail.** `npx vitest run tests/craft-detail-taped.test.tsx tests/craft-detail-taped-css.test.ts`
- [ ] **Step 4: Move the helpers to `src/lib/class-page.ts`, then run `npx vitest run tests/craft-detail.test.tsx`** and see it still pass.
- [ ] **Step 5: Implement the tokens, component and CSS.**
- [ ] **Step 6: Run the three test files and see them pass.**
- [ ] **Step 7: Commit** `git commit -m "feat: taped haveli workshop page component (design D)"`.

---

### Task 5: Pick the design on the public page and the admin preview page

**Files:**
- Create: `src/components/DesignPreviewBar.tsx` (client)
- Modify: `src/app/workshops/[slug]/page.tsx:15,49`, `src/app/dashboard/workshops/[id]/page.tsx:3,41`
- Test: `tests/workshop-design-page.test.tsx`

**Interfaces:**
- Consumes: `designForRequest()` (Task 2), `CraftDetailTaped` (Task 4).
- Produces: `DesignPreviewBar()`: `<div role="status" class="design-preview-bar">` "You are previewing the new workshop design. Only you can see it." + a "Stop preview" `.button` (DELETE `/api/admin/workshop-design/preview`, `aria-busy` while pending, then `router.refresh()`) + link "Workshop settings" to `/dashboard/workshops`.

Behaviour: in both pages, for the non-class branch, `const { design, previewing } = await designForRequest();` then `design === 'taped' ? <CraftDetailTaped …same props/> : <CraftDetail …/>`. The public page renders `<DesignPreviewBar />` above `<Breadcrumbs>` only when `previewing` and not `isClass`. Metadata, JSON-LD and breadcrumbs unchanged.

- [ ] **Step 1: Write the failing test**: mock `@/lib/workshop-design-request` (`designForRequest`), `@/lib/catalog` (`getWorkshopBySlug`, `workshopSlug`), `@/components/Share` (returns null), `@/components/ReserveButton`; render `await WorkshopPage({ params: Promise.resolve({ slug: 'x' }) })` to static markup:
  - `{ current, false }` → contains `class="cd cr"`, not `class="ct"`, no `design-preview-bar`.
  - `{ taped, false }` → contains `class="ct"`, no bar.
  - `{ taped, true }` → contains `class="ct"` and `design-preview-bar`.
  - `kind: 'class'` with `{ taped, true }` → `ClassDetail` markup, no `ct`, no bar.
- [ ] **Step 2: Run and see it fail.** `npx vitest run tests/workshop-design-page.test.tsx`
- [ ] **Step 3: Implement** the bar and both page changes.
- [ ] **Step 4: Run it together with `tests/workshop-preview.test.tsx` and `tests/workshop-public.test.tsx`** and see all pass (mock `designForRequest` to `{ current, false }` in those files if they now call it).
- [ ] **Step 5: Commit** `git commit -m "feat: workshop pages follow the design setting and admin preview"`.

---

### Task 6: Dashboard panel

**Files:**
- Create: `src/components/WorkshopDesignAdmin.tsx` (client)
- Modify: `src/app/dashboard/workshops/page.tsx` (load `getWorkshopDesignSetting()` and the preview state, render the panel above `SignTextAdmin`)
- Test: `tests/workshop-design-admin.test.tsx`

**Interfaces:**
- Consumes: routes from Tasks 1 and 2; `Toast` from `@/components/Toast`; `WorkshopDesign`.
- Produces: `WorkshopDesignAdmin({ live, previewing }: { live: WorkshopDesign; previewing: boolean })`.

Copy (exact):
- Heading: "Workshop page design".
- Status: `Live for everyone: Current design` / `Live for everyone: New design`.
- When live is current: `Preview new design` (outline; POST preview, then open `/workshops` in the same tab) or, when previewing, `Previewing: on` text + `Stop preview` (outline; DELETE); and `Publish new design` (`.button.primary`), confirm dialog text "Every in-person workshop, meetup, pop-up and market page will switch to the new design for all visitors." with `Publish` / `Cancel`.
- When live is taped: `Switch back to current design` (outline), confirm "Every in-person listing page will go back to the current design for all visitors." with `Switch back` / `Cancel`.
- Toasts: success "Published. Visitors see the new design within a few seconds." / "Switched back to the current design." / errors with the API's message.
- All buttons: `disabled` + `aria-busy` while pending; controls share `--control-h` and sit in `.admin-row-actions`.

The page reads `previewing` with `chooseDesign('current', cookie, session).previewing`, so it is true only for the admin who set the cookie.

- [ ] **Step 1: Write the failing test** (`renderToStaticMarkup`): `live: 'current', previewing: false` → contains `Live for everyone: Current design`, `Preview new design`, `Publish new design`, not `Switch back`; `previewing: true` → `Stop preview`, not `Preview new design`; `live: 'taped'` → `Live for everyone: New design`, `Switch back to current design`, not `Publish new design`.
- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement** the component and the page change (confirm dialog: reuse the pattern of the Delete confirm in `WorkshopsAdmin.tsx`).
- [ ] **Step 4: Run it with `tests/workshops-admin.test.tsx`** and see both pass.
- [ ] **Step 5: Commit** `git commit -m "feat: dashboard switch to preview and publish the new workshop page"`.

---

### Task 7: Whole-branch verification

- [ ] **Step 1:** `npm test` → all pass. `npx tsc --noEmit` → no errors. `npm run lint` if present → clean.
- [ ] **Step 2:** Start a dev server **on a port other than 3000** (3000 is the owner's): `PORT=3100 npm run dev` with `.env.local` (local DB on :5434; never `.env.backend`, which is production).
- [ ] **Step 3:** As a local admin: dashboard shows the panel; Preview new design; open three local listings (with 3 photos, with none, ended) and one meetup or market; check 390, 820, 1280 widths, light and dark, keyboard swap of photos, reduced motion; a private window (signed out) on the same URL shows the current design; Stop preview; Publish; private window now shows D; Switch back.
- [ ] **Step 4:** Note anything that looked wrong, fix in the owning task's files with a test, commit.
