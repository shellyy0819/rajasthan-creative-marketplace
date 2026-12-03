# Admin account flows: deactivate, delete, change email

Date: 2026-12-02. Branch: `fix/logout-deactivated-user` (PR #145). Status: draft for approval.

## Intent and why

Today an admin can toggle a user active or inactive and hard-delete a user who owns nothing. Changing someone's email is not possible from the screen, so it has been done with SQL on the live database. A hard delete leaves no backup and is refused for anyone who owns data, so a real seller can only be deactivated, never removed. Doing these by hand on live is risky and has already needed careful, manual safety steps.

The aim: an admin can deactivate, delete and change the email of an account from the Users screen, with the safety rules the owner has already set, so nobody needs raw SQL on live for these again.

The owner's standing rules (from earlier decisions, kept):
- Never delete a user (or their data) directly. Removal is a **soft delete**.
- A backup row is kept for deactivate and for delete.
- The removed person's open session ends at once.
- A deleted person's email is released so they can sign in again as a brand-new user and onboard from scratch.
- Seller-versus-admin restrictions stay as they are: only admins use these screens.

## Goals

1. **Deactivate / Activate.** The admin sees what the person owns and that they will be signed out at once. A backup copy is stored when deactivating. Reactivating needs no backup.
2. **Delete (soft).** Allowed even when the person owns products, workshops, orders or bookings. The row is kept and hidden; a backup is stored; their live products and their live workshops are hidden (set to `ARCHIVED`; drafts untouched; existing bookings stay as history and attendees are not notified); their email and Google id are freed.
3. **Change email.** A new "Change email" action. The server refuses an email that another live account holds, an invalid one, and the bootstrap-admin cases below. The change is recorded; the person is signed out and signs in again with the new Google account on the same row, keeping roles and products.
4. **Strong confirmation with the real impact.** Deactivate, Activate, Delete and Change email each open a confirmation dialog. For deactivate and delete the dialog first loads the person's actual impact from the server and shows it, so the admin can act before confirming (for example contact attendees of a host's workshops). Delete also asks the admin to type the person's email to confirm. If the action is refused (yourself, a bootstrap admin, the last active admin) the dialog says why and offers no confirm button.
5. Every action refuses the same cases the code already refuses: yourself, the last active admin, a bootstrap admin (`ADMIN_EMAILS`).

## Non-goals

- A "restore deleted user" screen. A deleted person can be restored from the backup with SQL; no UI in this work.
- A history screen. The backup table is read with SQL.
- Hard delete from the UI. Not offered anywhere.
- Changing a seller's public phone, WhatsApp or other profile details. Only the public email follows the login email (see decision 8), because `saveProfile` already forces it to be the login email.
- Sending any email or notification to the affected person.
- Merging two accounts when the new email already belongs to another live account: refused with a clear message.

## Anti-goals (a failure even if it technically works)

- Any path where a removed or deactivated person can still act, or still sees the site as signed in.
- A deleted person's old orders, bookings or products showing up for a new account that signs up with the same email.
- A delete or email change that can strand the site with no active admin.
- Losing the data: every deactivate, delete and email change must leave a backup row.

## Constraints

- Production is at migration 0038. PR #29 (`feat/user-soft-delete`, 548 commits behind) used migration numbers 0015 and 0016, which are taken. New migrations are written from the current number. PR #29 is the reference for the design, not merged.
- Sessions: a changed email and a deleted user already end the session (PR #143: the session lookup is by email, no row means `revoked`). A deactivated user is covered by PR #145. Nothing new is needed on the session side; the flows below rely on it.
- Node 22 for every command. Local DB only for testing; never touch the live database from this work.
- One page of the UI already exists (`UsersAdmin.tsx`, `src/lib/users.ts`, `/api/admin/users/...`). Reuse its structure, classes and the shared design rules; no new colours, fonts or sizes.

## Approaches considered

- **A. Merge PR #29.** Has the soft delete already. Rejected: 548 commits behind, clashes with `SessionGuard`, `auth.ts` and the taken migration numbers, and rebasing 4,000 lines of mostly snapshot JSON is riskier than re-writing the few hundred real lines.
- **B. Rebuild the design of #29 on today's code, plus change email. Chosen.** One branch, new migrations, tests, and one improvement over #29 (the email tombstone below).
- **C. Minimal: keep the hard delete, add change email and confirmations.** Rejected: drops the owner's soft-delete and backup rule, and a seller with data still could not be removed.

## Design

### Data

New migration (next number after 0038):
- `users.deleted_at timestamptz null`. A deleted user is hidden from the admin list and cannot sign in.
- Table `user_archive`: `id uuid pk`, `user_id uuid not null`, `email text not null`, `google_sub text`, `reason text not null` checked to `deactivated | deleted | email_changed`, `snapshot jsonb not null`, `archived_by uuid`, `created_at timestamptz`. No foreign key on purpose, so it outlives the user. Index on `user_id`. `snapshot` holds the user row, roles, seller profile and the user's products (id and status).

### Email tombstone (a deliberate difference from PR #29)

PR #29 frees a deleted user's email by turning the unique email index into a partial index (live users only) and then adding a "not deleted" filter to every query that looks a user up by email. Any lookup missed would match the deleted row.

Instead, on delete the row's email is rewritten to a tombstone that can never be a real address, `deleted+<user id>@deleted.invalid`, and the original email lives in `user_archive`. The existing unique index stays as it is. Result: no lookup by email can ever match a deleted row, the same person can sign up again with the old email as a new row, and the new account cannot see the old account's orders and bookings (they are tied to the tombstone row). Orders and bookings keep their own copy of the email text as history.

### Server (`src/lib/users.ts` and routes)

- `archiveUser(tx, id, reason, archivedBy)`: writes the backup row. Called first inside each transaction.
- `updateUser` (PATCH `active`): when deactivating a live user, archive (`deactivated`). Activating does not archive.
- `deleteUser` (DELETE): refuses self, a bootstrap admin, the last active admin. Then in one transaction: archive (`deleted`), set `deleted_at`, `active=false`, `google_sub=null`, email to the tombstone, and set the user's `APPROVED` products to `ARCHIVED` (drafts and already-archived untouched).
- New `changeUserEmail(id, newEmail, actorEmail)` and route `POST /api/admin/users/[id]/email`: refuses self, an invalid email, an email held by another row (case-insensitive), the user's own current email, a bootstrap admin's current email (the admin must edit `ADMIN_EMAILS` first), and a new email that is in `ADMIN_EMAILS` (the person would silently become an admin at sign-in). In one transaction: archive (`email_changed`, snapshot has the old email), update the email (stored lower-case), `google_sub=null`, `updated_at`.
- Every place that lists or picks users (the admin list, seller pickers, host lists) must exclude `deleted_at is not null`. The plan starts with a search for these.
- New `getUserImpact(id, actorEmail)` and route `GET /api/admin/users/[id]/impact` (admin only, 404 for a deleted or unknown id). It returns what a deactivate or delete would change, counted with the same rules the actions use: live (`APPROVED`) products, draft products, live (`APPROVED`) workshops, bookings on those live workshops, orders the person placed, bookings the person made, their roles, and `protectedReason` (`yourself`, `bootstrap admin` or `last active admin`) when the action would be refused.
- All three flows are admin only, through the existing `requireAdmin` gate, and return the same JSON error shape as today.

### UI (`UsersAdmin.tsx`)

Row actions: `Profile`, `Change email`, `Deactivate`/`Activate`, `Delete`. Each of the last three opens a small dialog (the existing dialog and `admin-confirm` patterns, the shared button classes, `PageLoader` and `Toast` for pending and result). The dialog states the consequences in plain words, for example:

```
Change email for Asha Sample
  Current   asha@x.com
  New       [ ______________ ]
  They are signed out now. They sign in again with the new
  Google account and keep their roles and products.
  Their public contact email on their profile is not changed.
  [Cancel] [Change email]
```
Deactivate and Delete load the impact when the dialog opens (a loader inside the dialog; the confirm button stays disabled until it has loaded) and show it, for example for Delete:

```
Delete Asha Sample (asha@x.com)?
  What happens
   - Signed out now. They cannot sign in again with this account.
   - 12 live products and 2 live workshops are hidden. 3 drafts stay.
   - 5 bookings on those workshops stay. Attendees are NOT told:
     contact them yourself first.
   - Orders (2) and bookings (1) they made stay as history.
   - Their email is freed: they can sign up again as a new person.
   - A backup copy is kept.
  Type asha@x.com to confirm  [ ______________ ]
  [Cancel] [Delete]
```
Deactivate shows the same facts but says live products and workshops stay visible and that Activate restores access. If `protectedReason` is set, the dialog shows it ("You cannot delete yourself", "Bootstrap admins (ADMIN_EMAILS) cannot be deleted", "At least one active admin is required") and has no confirm button.

## Tests

Server (PGlite, in `tests/users.test.ts` and `tests/users-api.test.ts`): every refusal above; the archive row for each action; soft delete hides the user, archives live products and leaves drafts; the email is a tombstone and the same email can sign up again as a new row with no access to the old orders; a changed email keeps roles and products; the last-admin and bootstrap guards. UI (`tests/users-admin.test.tsx`): the three dialogs, the typed-email confirmation, disabled states. A source-contract test that every query listing users excludes deleted rows.

## Decisions I made (the owner can change these)

1. Email tombstone instead of PR #29's partial index (reason above).
2. Deactivating a seller does **not** hide their live products. It is reversible and matches PR #29. Deleting does hide them.
3. No emails or notifications are sent.
4. Restore and history are SQL-only in this work.
5. The change-email dialog does not verify that the new address is a Google account; it can't. The text says it must be one.
6. The design doc and the work stay on `fix/logout-deactivated-user`, which grows PR #145 from a small fix into this feature. The plan can split a separate PR later if the owner prefers.

## Decisions added after the builder check (the owner can change these)

7. **Workshops and public pages on delete.** A deleted host's `APPROVED` workshops are set to `ARCHIVED`, like products. Existing bookings stay as history; attendees are not notified (the delete dialog shows the counts so the admin knows). A new booking cannot reach a deleted host. The host-notification lookup ignores a deleted host and falls back to the workshop's own contact email. A deleted seller's public artist page must stop resolving; the plan proves it with a test and filters the query if it still resolves.
8. **Public email on change.** If the seller profile's `public_email` equals the old login email, it is set to the new email in the same transaction (the profile already tracks the login email on every save). The dialog says the public email changes too only if it was the login email, and that the new address must be a Google account. Other public contact fields are untouched.
9. **Sessions are bound to the account, not just the email (changed after the automated security review).** The session token records the user's id at sign-in. At every session read the account found by the token's email must also have that id; otherwise the session is revoked. This closes a hole: before, a leftover cookie for an email that was freed (changed away, or deleted) would sign in as whoever later took that address. Now it ends for good, even if the same person signs up again with the same email (they just sign in again). Sessions issued before this change have no id; they adopt the account's id the first time they are read, and keep working by email until then.
10. **Old email after a change.** The old email is free. Signing in with it creates a new, role-less customer account. The change-email dialog says so.
11. **Which queries exclude deleted users.** Lists and pickers (admin Users list, last-admin counting, the seller picker in admin posts, the admin recipients of workshop mail) exclude `deleted_at is not null`. Queries that join `users` by id to show history keep working and show the placeholder email. This is proved with behaviour tests on the named queries, not a source scan.
12. **Deleted ids over the API.** Every admin users route (update, delete, change email, profile) answers 404 for a deleted id.
13. **Restore is SQL-only.** The backup keeps the original email. Restoring means putting the original email back on the row and clearing `deleted_at`; it needs the email to be unused by any live row.
14. **Workshops with no linked account.** A workshop with no linked host account (host_id is null) whose contact email is a person's email belongs to that mailbox, not to the account. Delete does not archive it and the impact summary does not count it; whoever holds that address keeps seeing it. Workshops that are linked to an account follow the account (item 1 fix: the contact email never overrides a linked account).

## Left to the builder

The migration number, exact column types for the snapshot, the dialog component structure, wording of the error messages, and the list of user-listing queries to update.
