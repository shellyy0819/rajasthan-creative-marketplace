# Admin account flows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From the admin Users screen, deactivate, soft-delete and change the email of an account, each with a backup row, a consequences dialog and the existing safety guards.

**Architecture:** Server logic stays in `src/lib/users.ts` (one transaction per action, each starting with `archiveUser`). Soft delete marks `users.deleted_at` and rewrites the row's email to a placeholder so no lookup by email can ever match it. Sessions already end by themselves (PR #143: no row for the cookie's email; PR #145: deactivated). The UI adds one dialog component used by three row actions.

**Tech Stack:** Next.js (App Router), Drizzle ORM + Postgres, Vitest + PGlite, React Testing Library. Node 22.

**Spec:** `docs/superpowers/specs/2026-12-02-admin-account-flows-design.md` (read it first, including "Decisions added after the builder check").

## Global Constraints

- Node 22 for every command (`source ~/.nvm/nvm.sh && nvm use 22`). Default shell node is 18.
- Local database only (`.env.local`, `localhost:5434`). Never run migrations, scripts or tests against `.env.backend` (live Neon). Check `echo $DATABASE_URL` is empty first.
- Work on branch `fix/logout-deactivated-user` in the worktree `/Users/shellyagarwal/Downloads/rcm-deactivated-logout`. Commit messages are plain: no `Co-Authored-By` or other attribution line. GitHub actions use the `shellyy0819` account.
- Migration numbers continue after `0038`. Generate with `npm run db:generate -- --name admin_account_flows`; do not hand-edit the snapshot JSON.
- Only admins use these flows: every route goes through `requireAdmin`. Seller-versus-admin restrictions elsewhere do not change.
- Every action refuses: yourself, the last active admin, a bootstrap admin (`ADMIN_EMAILS` via `roleFor(email) === 'admin'`). Error shape is `ApiError(status, message)`.
- Placeholder email format, exact: `deleted+<user id>@deleted.invalid`.
- Archive reasons, exact: `deactivated`, `deleted`, `email_changed`.
- UI follows the `rang-rajasthan-design` skill: reuse `.button`, `.button.primary`, `.button.danger`, `.admin-confirm`, `Toast`, `PageLoader`; no new colours, fonts or font sizes; required inputs use `required` plus a `.lbl` span.
- Error messages (exact, 409 unless noted): `Bootstrap admins (ADMIN_EMAILS) cannot be deleted.`; `You cannot change your own email.`; `That email already belongs to another account.`; `The new email is the same as the current one.` (400); `Enter a valid email address.` (400); `This account is a bootstrap admin (ADMIN_EMAILS). Change ADMIN_EMAILS first.`; `That email is a bootstrap admin address (ADMIN_EMAILS).`; deleted or unknown id: `User not found.` (404).

## Review Focus

1. Deleting a host whose workshop already has bookings: workshop archived, bookings kept, no mail goes to the placeholder address (Task 6).
2. A new email that differs from another account only by case or surrounding spaces is refused as taken (Task 4).
3. Deleting or deactivating the last active admin, including when only a bootstrap admin remains elsewhere, is refused; a second admin makes it allowed (Task 2 and 3).
4. The same person signing up again with the old email after a delete gets a fresh account that cannot see the old account's orders or bookings (Task 6).
5. Changing the email of a customer with no roles, and of a seller with no profile row, works and does not fail on the public email sync (Task 4).
6. Typing the email to confirm a delete ignores case and surrounding spaces, and the button stays disabled until it matches (Task 7).
7. Impact counts match exactly what the action changes: a draft product or workshop is not counted as live, and a deleted host's bookings are counted only for their live workshops (Task 5).
8. A refused action (yourself, bootstrap admin, last active admin) shows why in the dialog and offers no confirm button (Task 7).
9. An old session cookie must never sign in as whoever later takes the freed email, after a delete or an email change (Task 4b).

---

### Task 1: Schema and migration

**Files:**
- Modify: `src/db/schema.ts` (the `users` table near line 50; add `userArchive` after it)
- Create: `drizzle/0039_admin_account_flows.sql` (generated) and its `drizzle/meta` snapshot and journal entry (generated)
- Test: `tests/user-archive.test.ts`

**Interfaces:**
- Produces: `users.deletedAt` (`timestamp with time zone`, nullable, `mode: 'date'`); `userArchive` table export with columns `id uuid pk default random`, `userId uuid not null`, `email text not null`, `googleSub text`, `reason text not null`, `snapshot jsonb not null`, `archivedBy uuid`, `createdAt timestamptz not null default now()`; a check `user_archive_reason_valid` allowing only the three reasons; index `user_archive_user_idx` on `user_id`. No foreign key to `users` (it must outlive the user). Export `type UserArchiveRow = typeof userArchive.$inferSelect`.

- [ ] **Step 1: Write the failing test** `tests/user-archive.test.ts`: inserts a `user_archive` row for a fresh random `user_id` with reason `deleted` and a `snapshot` object (passes); inserting reason `restored` rejects (check violation); selecting a user shows `deletedAt` is `null` for a seeded user.
- [ ] **Step 2: Run** `npx vitest run tests/user-archive.test.ts` and confirm it fails (`userArchive` is not exported).
- [ ] **Step 3: Add the column and table** to `src/db/schema.ts` as specified above, then run `npm run db:generate -- --name admin_account_flows` and check the generated SQL only adds the column, the table, the check and the index.
- [ ] **Step 4: Run** the test again; expect PASS. Run `npx tsc --noEmit`; expect no output.
- [ ] **Step 5: Commit** `git add src/db/schema.ts drizzle tests/user-archive.test.ts` with the message "Users: a deleted_at column and a user_archive backup table".

### Task 2: Archive on deactivate, and deleted users are invisible

**Files:**
- Modify: `src/lib/users.ts` (`listUsers` line ~33, `loadUser` ~37, `adminsExcluding` ~48, `updateUser` ~81, `getProfileById` ~153, `saveProfile` ~160)
- Test: `tests/users.test.ts` (new `describe('archive and deleted users')`)

**Interfaces:**
- Consumes: Task 1 (`userArchive`, `users.deletedAt`).
- Produces (module-private in `users.ts`, used by Tasks 3 and 4): `type ArchiveReason = 'deactivated' | 'deleted' | 'email_changed'` and `async function archiveUser(tx: Tx, id: string, reason: ArchiveReason, archivedBy: string, extra?: Record<string, unknown>): Promise<void>`. It inserts one `user_archive` row: `userId`, the user's current `email` and `googleSub`, `reason`, `archivedBy`, and `snapshot = { user: <users row>, roles: <user_roles rows>, sellerProfile: <row or null>, products: [{id, status}], workshops: [{id, status}], ...extra }`.

- [ ] **Step 1: Write the failing tests** in `tests/users.test.ts`:
  - `deactivating a live user writes one 'deactivated' archive row (snapshot has user, roles, products, workshops, archivedBy = the admin's id); activating again writes none; deactivating an already inactive user writes none`.
  - `listUsers, updateUser and the last-admin count ignore a user whose deleted_at is set` (set `deletedAt` directly in the test DB; `updateUser(id, { active: true }, admin.email)` rejects with status 404 `User not found.`).
  - `getProfileById and saveProfile answer 404 for a deleted user`, and the admin profile route `GET /api/admin/users/:id/profile` does too (add the case to `tests/users-api.test.ts`).
- [ ] **Step 2: Run** `npx vitest run tests/users.test.ts -t "archive and deleted users"`; expect FAIL.
- [ ] **Step 3: Implement** `archiveUser`; call it in `updateUser` only when `raw.active === false && u.active`, before the update; add `isNull(users.deletedAt)` to `listUsers`, `loadUser`, the `select ... for('update')` in `updateUser`, the user selection in `adminsExcluding`, and the user lookups in `getProfileById` and `saveProfile` (a deleted id is `ApiError(404, 'User not found.')`).
- [ ] **Step 4: Run** `npx vitest run tests/users.test.ts tests/users-api.test.ts`; expect PASS (existing tests unchanged by this task).
- [ ] **Step 5: Commit** "Users: deactivating backs the account up, and deleted users drop out of lists and the admin count".

### Task 3: Soft delete

**Files:**
- Modify: `src/lib/users.ts` (`deleteUser`, ~line 108), `src/db/people.ts` (add `tombstoneEmail`)
- Test: `tests/users.test.ts` (replace the existing `describe('deleteUser ...')` at ~line 85, whose hard-delete expectations no longer hold)

**Interfaces:**
- Consumes: Task 2 (`archiveUser`, deleted-user filters).
- Produces: `export const tombstoneEmail = (id: string): string` in `src/db/people.ts` returning `deleted+${id}@deleted.invalid`. `deleteUser(id: string, actorEmail: string): Promise<void>` now soft-deletes.

- [ ] **Step 1: Write the failing tests** (replacing the old block):
  - `soft delete keeps the row: deleted_at set, active false, google_sub null, email is tombstoneEmail(id), roles and seller profile still there; listUsers no longer shows it`.
  - `a 'deleted' archive row holds the ORIGINAL email, the Google id and the snapshot`.
  - `delete works for a seller who owns products, workshops, orders and bookings; APPROVED products and APPROVED workshops become ARCHIVED, DRAFT ones stay DRAFT, orders and bookings are untouched`.
  - `refuses yourself (409 'You cannot delete yourself.'), a bootstrap admin (409 'Bootstrap admins (ADMIN_EMAILS) cannot be deleted.'), the last active admin (409 'At least one active admin is required.'), an unknown or already deleted id (404)`; with a second admin the first can be deleted.
  - `the same email can create a new user right after a delete (createUser succeeds, new id)`.
- [ ] **Step 2: Run** the block; expect FAIL.
- [ ] **Step 3: Implement** `deleteUser` in one transaction after `lockAdmins`: guards in the order above, `archiveUser(tx, id, 'deleted', me.id)`, then update the user row (`deletedAt`, `active: false`, `googleSub: null`, `email: tombstoneEmail(id)`, `updatedAt`), then set `products` with `sellerId = id` and `status = 'APPROVED'` and `workshops` with `hostId = id` and `status = 'APPROVED'` to `'ARCHIVED'`.
- [ ] **Step 4: Run** `npx vitest run tests/users.test.ts tests/users-api.test.ts`; expect PASS.
- [ ] **Step 5: Commit** "Users: delete is a soft delete with a backup; live products and workshops are hidden and the email is freed".

### Task 4: Change email

**Files:**
- Modify: `src/lib/users.ts` (add `changeUserEmail`)
- Create: `src/app/api/admin/users/[id]/email/route.ts`
- Test: `tests/users.test.ts`, `tests/users-api.test.ts`

**Interfaces:**
- Consumes: Task 2 (`archiveUser` with `extra`).
- Produces: `changeUserEmail(id: string, input: unknown, actorEmail: string): Promise<AdminUser>` where `input` is `{ email: string }`; `POST /api/admin/users/[id]/email` with the same body, admin only, returns the `AdminUser` JSON; a non-UUID id answers 404 like the sibling route.

- [ ] **Step 1: Write the failing tests:**
  - `changes the email (stored lower-case, trimmed), keeps roles, products and seller profile, nulls google_sub, writes an 'email_changed' archive row whose snapshot extra holds previousEmail and newEmail`.
  - `refuses: invalid or empty or non-string email (400 'Enter a valid email address.'), same as current ignoring case (400), taken by another live row ignoring case and spaces (409), yourself (409), a bootstrap admin's current email (409), a new email listed in ADMIN_EMAILS (409), a deleted or unknown id (404)`.
  - `a deleted user's original email is free again: another user can take it (the deleted row holds the placeholder)`.
  - `public email follows: a seller whose profile public_email equals the old email gets the new one; a differing public_email is left alone; a customer with no roles and a seller with no profile row both change without error`.
  - API: `POST` as admin returns 200 with the user; as a seller 403; anonymous 401; bad id 404; body errors pass through with their status.
- [ ] **Step 2: Run** the new tests; expect FAIL.
- [ ] **Step 3: Implement** with the same `EMAIL_RE`, 254-char limit and `normEmail` the `createUser` function uses; run inside `lockAdmins` and one transaction; row selected `for('update')` with `deleted_at is null`; archive first with `extra = { previousEmail, newEmail }`.
- [ ] **Step 4: Run** `npx vitest run tests/users.test.ts tests/users-api.test.ts`; expect PASS.
- [ ] **Step 5: Commit** "Users: an admin can change a person's email; they keep roles and products and are signed out".

### Task 4b: Bind sessions to the account id

**Files:**
- Modify: `src/lib/roles.ts` (`Access`, `resolveAccess`), `src/auth.ts` (`jwt` callback), `src/types-next-auth.d.ts` (JWT type)
- Test: `tests/roles.test.ts`

**Interfaces:**
- Consumes: Task 3 (a deleted row holds the placeholder email) and Task 4 (an email change keeps the same row id).
- Produces: `Access` gains `id?: string` (the id of the user row found by email; absent when no row). `resolveAccess(email: string): Promise<Access>` keeps its signature. The JWT gains `uid?: string`. In the `jwt` callback: when the token has no `uid` and `access.id` exists, set `token.uid = access.id` (first sign-in, and old sessions adopting an id); when the token has a `uid` and `access.id` exists and they differ, treat the session as gone (`token.gone = true`).

- [ ] **Step 1: Write the failing tests** in `tests/roles.test.ts`:
  - `a session records the user id the first time it is read: jwt({ token: { email } }) sets token.uid to the row's id`.
  - `a session whose email now belongs to a DIFFERENT account is gone: delete the person, let someone else sign up with the same email (upsertUserOnSignIn), then jwt with the old token ({ email, uid: oldId }) gives gone: true, while a token for the new account is fine`.
  - `an email change ends the old session: after changeUserEmail the old token (old email, same uid) is gone, and a token with the new email and the same uid is fine`.
  - `an old session with no uid keeps working by email and adopts the id` and `a database error does not end a session` (existing behaviour kept).
- [ ] **Step 2: Run** `npx vitest run tests/roles.test.ts -t "user id|DIFFERENT|email change ends"`; expect FAIL.
- [ ] **Step 3: Implement** in `resolveAccess` returning the found row's id in `Access.id` (it already selects by email), and the `uid` logic in the `jwt` callback as stated above; add `uid?: string` to the JWT type.
- [ ] **Step 4: Run** `npx vitest run tests/roles.test.ts tests/auth-config.test.ts tests/session-guard.test.tsx tests/authz.test.ts`; expect PASS. Run `npx tsc --noEmit`; expect no output.
- [ ] **Step 5: Commit** "Sessions: a session is tied to the account id as well as the email, so a freed address cannot be reached with an old cookie".

### Task 5: Impact summary

**Files:**
- Modify: `src/lib/users.ts` (add `getUserImpact`), `src/lib/types.ts` (add `UserImpact`)
- Create: `src/app/api/admin/users/[id]/impact/route.ts`
- Test: `tests/users.test.ts`, `tests/users-api.test.ts`

**Interfaces:**
- Consumes: Task 2 (deleted-user filter), Task 3 (what a delete changes: `APPROVED` products and workshops).
- Produces: `type UserImpact = { email: string; roles: ('seller' | 'admin')[]; liveProducts: number; draftProducts: number; liveWorkshops: number; bookingsOnLiveWorkshops: number; ordersPlaced: number; bookingsMade: number; protectedReason?: 'yourself' | 'bootstrap admin' | 'last active admin' }` in `src/lib/types.ts`. `getUserImpact(id: string, actorEmail: string): Promise<UserImpact>`. `GET /api/admin/users/[id]/impact`: admin only, 404 for a deleted, unknown or non-UUID id. `liveProducts` and `liveWorkshops` are the `APPROVED` ones (exactly what Task 3 archives); `draftProducts` are `DRAFT` ones; `bookingsOnLiveWorkshops` counts rows in `bookings` whose workshop is one of the person's `APPROVED` workshops; `ordersPlaced` and `bookingsMade` are the rows with their `user_id`. `protectedReason` is set when a delete or deactivate would be refused: the actor is that user, the user is a bootstrap admin, or they are the last active admin.

- [ ] **Step 1: Write the failing tests:**
  - `counts live and draft products and live workshops separately; archived ones count nowhere`.
  - `bookingsOnLiveWorkshops counts bookings on the person's APPROVED workshops only (not on DRAFT or ARCHIVED ones)`.
  - `ordersPlaced and bookingsMade count the person's own rows`.
  - `protectedReason is 'yourself' for the actor, 'bootstrap admin' for an ADMIN_EMAILS address, 'last active admin' for the only active admin, and undefined otherwise (a second admin removes the last-admin reason)`.
  - `a deleted, unknown or non-UUID id answers 404`; API: admin 200, seller 403, anonymous 401.
- [ ] **Step 2: Run** `npx vitest run tests/users.test.ts tests/users-api.test.ts -t "impact"`; expect FAIL.
- [ ] **Step 3: Implement** `getUserImpact` with plain count queries (no transaction needed) reusing `adminsExcluding` and `roleFor` for `protectedReason`; add the route next to the sibling `[id]` routes using the same `UUID` check and `requireAdmin`.
- [ ] **Step 4: Run** the same command; expect PASS. Run `npx tsc --noEmit`; expect no output.
- [ ] **Step 5: Commit** "Users: an impact summary says what a deactivate or delete would change".

### Task 6: Side effects of a delete

**Files:**
- Modify: `src/lib/booking-notify.ts` (`hostEmailFor`, ~line 14), `src/lib/workshop-notify.ts` (admin recipients, ~line 17), `src/lib/admin-posts.ts` (seller picker query, ~line 71), and `src/lib/artists.ts` only if the test below shows a deleted seller's artist page still resolves
- Test: `tests/users-delete-effects.test.ts`

**Interfaces:**
- Consumes: Task 3 (`deleteUser`, `tombstoneEmail`).
- Produces: no new exports.

- [ ] **Step 1: Write the failing tests:**
  - `hostEmailFor ignores a deleted host and returns the workshop's contact_email (or null), never the placeholder`.
  - `workshop mail to admins skips a deleted admin`.
  - `the admin products seller picker does not list a deleted seller`.
  - `a deleted seller's public artist page no longer resolves (use the same lookup the page uses)`.
  - `re-registration: after deleting a person who has an order and a booking, signing in again with the same email (upsertUserOnSignIn) creates a new user row, and listOrders for that email returns nothing; the old order still exists under the placeholder row`.
  - `an old session cookie for a deleted email resolves to gone: resolveAccess(oldEmail) is { gone: true } until the person signs up again`.
- [ ] **Step 2: Run** the file; expect the first four to FAIL (the last two should already pass; keep them as pins).
- [ ] **Step 3: Implement** the smallest change per failing test: `isNull(users.deletedAt)` in the three queries; the artists query only if its test fails.
- [ ] **Step 4: Run** `npx vitest run tests/users-delete-effects.test.ts` and the existing notify, artists and admin-posts tests; expect PASS.
- [ ] **Step 5: Commit** "Users: a deleted host gets no booking mail, and a deleted seller is out of pickers and public pages".

### Task 7: The Users screen

**Files:**
- Create: `src/components/UserActionDialog.tsx`
- Modify: `src/components/UsersAdmin.tsx` (row actions ~lines 106 to 127), `src/app/globals.css` only if a needed style has no existing class
- Test: `tests/users-admin.test.tsx` (extend its fetch mock with `POST /api/admin/users/:id/email`)

**Interfaces:**
- Consumes: the routes of Tasks 3, 4 and 5 (`DELETE /api/admin/users/:id`, `PATCH ... { active }`, `POST ... /email { email }`, `GET ... /impact` returning `UserImpact`).
- Produces: `UserActionDialog` with props `{ kind: 'email' | 'deactivate' | 'activate' | 'delete'; user: AdminUser; impact?: UserImpact; impactLoading: boolean; busy: boolean; error?: string; onCancel: () => void; onConfirm: (value?: string) => void }`. `UsersAdmin` fetches the impact when a deactivate or delete dialog opens and passes it in. It is `role="dialog"`, traps focus, closes on Escape, backdrop and Cancel, returns focus to the opener. Model its structure on `StockDialog.tsx`.

- [ ] **Step 1: Write the failing tests** (names with assertions):
  - `row shows Profile, Change email, Deactivate and Delete; the buttons for your own row are disabled`.
  - `Change email: dialog shows the current email, says the person is signed out and keeps roles and products and that the old email becomes free and the public email follows; Change email stays disabled until a valid new email is typed; confirm sends POST /email with the lower-cased trimmed address and the list shows the new email; a 409 shows the server message in the dialog and keeps it open`.
  - `Deactivate: the dialog shows a loader while the impact loads and the confirm button is disabled until it has; then it lists live products and live workshops (and says they stay visible), says the person is signed out now and that Activate restores access; confirm sends PATCH { active: false }`.
  - `Activate sends { active: true } after a short confirmation, with no impact request`.
  - `a dialog for a protected person (protectedReason set) shows the reason text and has no confirm button`.
  - `a failed impact request shows an error and no confirm button`.
  - `Delete: after the impact loads the dialog shows live and draft products, live workshops, bookings on them, the orders and bookings the person made, says live products and workshops are hidden, attendees are NOT notified (the admin should contact them first), the email is freed and a backup is kept; the confirm button is disabled until the user's email is typed (case and surrounding spaces ignored); confirm sends DELETE and the row leaves the list`.
  - `Escape and Cancel close a dialog without calling the API`.
- [ ] **Step 2: Run** `npx vitest run tests/users-admin.test.tsx`; expect FAIL.
- [ ] **Step 3: Implement** the dialog and wire the three actions in `UsersAdmin.tsx`, replacing the inline `admin-confirm` delete. Keep the existing `act`, `call`, `Toast` and `PageLoader` plumbing; show the API error inside the dialog and a toast on success. Check the result at 390px, about 700px and 1280px in light and dark mode against two sibling admin pages.
- [ ] **Step 4: Run** `npx vitest run tests/users-admin.test.tsx tests/typography.test.ts` and `npx tsc --noEmit`; expect PASS and no output.
- [ ] **Step 5: Commit** "Users screen: change email, and deactivate and delete dialogs that state the consequences".

### Task 8: Verify and hand over

**Files:**
- Modify: PR #145 title and description (on GitHub)

- [ ] **Step 1: Run the whole suite in batches** with `npx vitest run --maxWorkers=4`; reruns of any timeout failures alone with `--maxWorkers=2` must pass (PGlite timeouts under load are known). Run `npx tsc --noEmit`; expect no output.
- [ ] **Step 2: Apply the migration to the local database only** with `npm run db:migrate` (reads `.env.local`); confirm `\d users` shows `deleted_at` and `user_archive` exists. Do not touch live.
- [ ] **Step 3: Try it by hand on the local dev server** (stop the user's server on :3000 only if they agree, otherwise ask): change an email and confirm the signed-in test person is logged out; deactivate and confirm the same; delete a seller who owns a product and confirm the product leaves the shop and the same email can sign up again.
- [ ] **Step 4: Update PR #145** title and description to cover all three flows, the migration, the placeholder email, and the owner's decisions list; note that the migration reaches production at deploy through the docker `migrate` service.
- [ ] **Step 5: Push** the branch.
