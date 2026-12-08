# Feature plan: Close a group (F1)

CIS 285 Final Project, Ibrahim Bdeir. Repository: `cis285-final-ibdeir12`, branch
`feature/ibdeir12-final`.

A group that has finished (a trip is over, roommates moved out) can be **closed**. While it is
closed the server refuses every change to its expenses, every group page shows a "Closed" banner,
and the Settings page offers **Reopen group**. Closing is reversible and never deletes anything.

## 1. Existing system (Part A)

### Architecture

[`design/final/architecture.puml`](../../design/final/architecture.puml)

Spliit is one Next.js (App Router) application. The browser runs React client components under
`src/app/` and `src/components/`; they talk to the server only through the tRPC React client
(`src/trpc/client.tsx`), which batches calls to the single route handler
`src/app/api/trpc/[trpc]/route.ts`. That handler hands every request to `appRouter`
(`src/trpc/routers/_app.ts`), a tree of routers: `groups` (create, get, getDetails, list, update,
delete, restore) with sub-routers `groups.expenses`, `groups.balances`, `groups.stats` and
`groups.activities`, plus `categories`. Each procedure validates its input with a zod schema and
calls a function in `src/lib/api.ts`, the only module that reads and writes the database. The
zod schemas live in `src/lib/schemas.ts` and are shared with the browser, where react-hook-form
uses them through `zodResolver`, so the same rules run on both sides. Pure calculations (balances,
totals, shares, recurrence, currency conversion) are separate modules in `src/lib/`. Database
access goes through `src/lib/prisma.ts`, which builds one `PrismaClient` (generated into
`src/generated/prisma/` from `prisma/schema.prisma`) on top of the `pg` driver adapter, and
PostgreSQL 17 holds the data. A few server components (for example `generateMetadata` in
`src/app/groups/[groupId]/layout.tsx`) call `src/lib/api.ts` directly through
`src/app/cached-functions.ts` instead of going through tRPC.

### Data model

[`design/final/data-model.puml`](../../design/final/data-model.puml)

A `Group` owns its `Participant`s, `Expense`s and `Activity` log entries; all three cascade when
the group is deleted. An `Expense` belongs to one group, is paid by one participant (`paidById`)
and is shared with one or more participants through the join table `ExpensePaidFor`, whose
`shares` column drives uneven splits together with the `SplitMode` enum. Amounts are integers in
the currency's minor unit, and an expense can carry the original amount and currency plus a
conversion rate. An expense may reference one `Category` (id 0 is the default), may own
`ExpenseDocument` images, and may be the current frame of a `RecurringExpenseLink`, which stores
when the next occurrence is due according to the `RecurrenceRule` enum. `Activity` records what
happened in a group (`ActivityType`), with `participantId` and `expenseId` kept as plain columns
so an entry survives the deletion of what it describes. `Group.deleteAt` implements the existing
soft-delete grace period; the new `closedAt` column follows the same nullable-timestamp pattern.

### Request trace: "add an expense"

1. The page `src/app/groups/[groupId]/expenses/create/page.tsx` (server component) reads the
   runtime feature flags and renders `CreateExpenseForm`
   (`src/app/groups/[groupId]/expenses/create-expense-form.tsx`, client component).
2. `CreateExpenseForm` loads the group and categories with `trpc.groups.get.useQuery` and
   `trpc.categories.list.useQuery`, mints an expense id with `randomId()`, and renders
   `ExpenseForm` (`src/app/groups/[groupId]/expenses/expense-form.tsx`).
3. `ExpenseForm` builds a react-hook-form with `zodResolver(expenseFormSchema)` from
   `src/lib/schemas.ts`. On submit, the form values are validated in the browser first; invalid
   fields show messages and nothing is sent.
4. Valid values reach `CreateExpenseForm`'s `onSubmit`, which calls
   `trpc.groups.expenses.create.useMutation().mutateAsync({ groupId, expenseFormValues,
   participantId, expenseId })`.
5. The tRPC client (`src/trpc/client.tsx`, superjson transformer) POSTs to
   `/api/trpc/groups.expenses.create`, handled by `src/app/api/trpc/[trpc]/route.ts`.
6. `createGroupExpenseProcedure` in `src/trpc/routers/groups/expenses/create.procedure.ts`
   re-validates the input with zod (`groupId`, `expenseFormSchema`, optional `participantId`,
   optional 21-character `expenseId`) and calls `createExpense()` in `src/lib/api.ts`.
7. `createExpense()` loads the group with `getGroup()` (`prisma.group.findUnique` with
   participants), checks that the payer and every paid-for participant belong to the group,
   writes a `CREATE_EXPENSE` row with `logActivity()`, and then `prisma.expense.create()` inserts
   the `Expense` with its nested `ExpensePaidFor` rows (and a `RecurringExpenseLink` when the
   expense repeats).
8. Prisma (`src/lib/prisma.ts`, `pg` adapter) runs the SQL against PostgreSQL. The procedure
   returns `{ expenseId }`; the form invalidates the `groups.expenses` and `groups.stats` queries
   and navigates back to `/groups/[groupId]`.

## 2. Existing code I will change

| File | What it does today | Change |
|------|--------------------|--------|
| `prisma/schema.prisma` | Prisma models and enums | Add `Group.closedAt DateTime?` and the `CLOSE_GROUP` / `REOPEN_GROUP` values of `ActivityType` |
| `src/lib/api.ts` | All database reads and writes | Add `closeGroup()` and `reopenGroup()`; call `assertGroupOpen()` in `createExpense()`, `updateExpense()` and `deleteExpense()` |
| `src/trpc/routers/groups/index.ts` | Wires the `groups` router | Register the new `close` and `reopen` procedures |
| `src/app/groups/[groupId]/layout.client.tsx` | Client layout for every group page: header, deletion notice, children | Render the new `ClosedGroupNotice` banner |
| `src/components/group-form.tsx` | Create/edit group form (Settings page), including the delete-group card | Add a "Close group" / "Reopen group" card above the delete card |
| `src/app/groups/[groupId]/expenses/page.client.tsx` | Expense list page with the "+" create button | Hide the create button while the group is closed |
| `src/app/groups/[groupId]/expenses/expense-list.tsx` | Expense list, including the empty state with its "Create the first one" link | Hide that link while the group is closed |
| `src/app/groups/[groupId]/expenses/expense-form.tsx` | Expense create/edit form | Show a closed notice and disable Save and Delete while the group is closed |
| `src/app/groups/[groupId]/activity/activity-item.tsx` | Turns an `Activity` row into a sentence | Render the two new activity types |
| `messages/en-US.json` | UI strings (other locales fall back to it) | Add the new strings |
| `package.json` | Scripts | Add `seed:demo` |

New files: `src/lib/group-closing.ts` (+ `.test.ts`), `src/trpc/routers/groups/close.procedure.ts`,
`src/trpc/routers/groups/reopen.procedure.ts`, `src/components/close-group-button.tsx`,
`src/app/groups/[groupId]/closed-group-notice.tsx`, `src/scripts/seedDemo.ts`, one migration
folder under `prisma/migrations/`, and tests next to the changed code.

## 3. Requirements

- **FR-01 Close a group.** A participant can close an open group from the Settings page.
  *Given* an open group, *when* I click "Close group" and confirm, *then* the group's `closedAt`
  is set, the button becomes "Reopen group", and a `CLOSE_GROUP` entry appears in Activity.
- **FR-02 Reopen a group.** A participant can reopen a closed group from the Settings page or the
  banner. *Given* a closed group, *when* I click "Reopen group", *then* `closedAt` is cleared, the
  banner disappears, expenses can be changed again, and a `REOPEN_GROUP` activity is logged.
- **FR-03 Server rejects expense changes while closed.** *Given* a closed group, *when* any
  client calls `groups.expenses.create`, `groups.expenses.update` or `groups.expenses.delete` for
  it (including a direct API call that bypasses the UI), *then* the server answers with a tRPC
  `PRECONDITION_FAILED` error whose message says the group is closed, and the database is not
  changed.
- **FR-04 Closed banner.** *Given* a closed group, *when* I open any of its pages (expenses,
  balances, stats, activity, information, settings), *then* a "This group is closed" banner with
  the closing date is shown under the group header, and the expense page's create button and the
  expense form's Save/Delete buttons are unavailable.
- **FR-05 Closing is idempotent and safe.** *Given* a group that is already closed (or already
  open), *when* a second close (or reopen) request arrives, *then* it fails with a clear error and
  nothing is logged twice; closing never changes balances, expenses or participants.
- **NFR-01 Existing behavior unchanged.** Every existing Jest test still passes, `npm run
  check-types` passes, an open group behaves exactly as before, and a fresh Codespace on `main`
  still starts and migrates without manual steps.
- **Out of scope:** closing automatically on a date, permissions (Spliit has no accounts, so
  anyone who can open the group can close it), blocking group-settings edits while closed
  (settings stay editable so the group can be reopened), closed-group filtering on the groups
  list, and exporting.

## 4. Design

### Database

- `Group.closedAt DateTime?` (null = open). Same nullable-timestamp pattern as `deleteAt`.
- `ActivityType` gains `CLOSE_GROUP` and `REOPEN_GROUP`.
- Migration: `npx prisma migrate dev --name add_group_closed_at`, producing
  `prisma/migrations/<timestamp>_add_group_closed_at/migration.sql` with
  `ALTER TABLE "Group" ADD COLUMN "closedAt" TIMESTAMP(3);` and two
  `ALTER TYPE "ActivityType" ADD VALUE ...` statements. Existing migrations are not touched.

### API

- `src/lib/group-closing.ts`: `isGroupClosed(group)` and `assertGroupOpen(group)`, which throws
  `TRPCError({ code: 'PRECONDITION_FAILED', message: 'This group is closed. Reopen it to add,
  edit or delete expenses.' })`. Pure, unit-tested.
- `src/lib/api.ts`:
  - `closeGroup(groupId, participantId?)`: one conditional `prisma.group.updateMany({ where: {
    id, closedAt: null }, data: { closedAt: now } })`; if `count === 0` it throws ("Invalid group
    ID" or "Group is already closed"); then `logActivity(CLOSE_GROUP)`. Mirrors
    `scheduleGroupDeletion()`.
  - `reopenGroup(groupId, participantId?)`: the inverse (`where: { id, closedAt: { not: null }
    }`, `data: { closedAt: null }`), then `logActivity(REOPEN_GROUP)`.
  - `createExpense()`, `updateExpense()`, `deleteExpense()` call `assertGroupOpen(group)` right
    after loading the group, before logging or writing anything.
- tRPC: `groups.close` and `groups.reopen` mutations, input `z.object({ groupId:
  z.string().min(1), participantId: z.string().optional() })`, same shape as `groups.restore`.
  The existing `groups.get` already returns `closedAt` because it returns the whole `Group` row.

### UI

- Settings page (`/groups/[groupId]/edit`, `src/components/group-form.tsx`): a card "Close group"
  with a description and `CloseGroupButton`; when the group is closed the card reads "Reopen
  group". The button shows a spinner while the mutation runs, invalidates `groups` queries on
  success, and shows a destructive toast on failure (same pattern as `DeleteGroupButton`).
- Every group page: `ClosedGroupNotice` (modelled on `DeleteGroupNotice`) renders a bordered
  card "This group is closed" with the date and a "Reopen group" button, placed in
  `layout.client.tsx` next to `DeleteGroupNotice`.
- Expenses page: the "+" button and "Create the first one" link are hidden while closed.
  Expense form: an inline notice and disabled Save/Delete while closed (the server check is the
  real guard; this only avoids a confusing round trip).

Sketch of the Settings page while open:

```
+-----------------------------------------------------------+
| Group settings                                            |
| [name] [currency] [information] [participants...]  [Save] |
|                                                           |
| +---------------------- Close group -------------------+ |
| | Closing freezes the group: nobody can add, edit or   | |
| | delete expenses until it is reopened. Balances stay. | |
| | [ Close group ]                                      | |
| +-------------------------------------------------------+ |
| +---------------------- Delete group ------------------+ |  (only if enabled)
+-----------------------------------------------------------+
```

While closed, every group page starts with:

```
+--------------------------------------------------------------+
| This group is closed                                         |
| Closed on Dec 3, 2026. Expenses cannot be added, edited or   |
| deleted. Reopen it to make changes.          [Reopen group]  |
+--------------------------------------------------------------+
```

### Sequence diagram

[`design/final/sequence.puml`](../../design/final/sequence.puml): closing the group from
Settings (UI, tRPC, `closeGroup()`, Prisma, PostgreSQL), then an attempt to add an expense to the
closed group that `assertGroupOpen()` rejects.

### Demo data

`npm run seed:demo` (`src/scripts/seedDemo.ts`, run with `tsx`) is idempotent: it creates group
`final-demo` ("Cabin weekend") with participants Alice, Bob and Charlie and four expenses, and
closes the group, so `/groups/final-demo` shows the banner immediately. Running it again changes
nothing.

## 5. Test results

Run on 2026-12-01 on the feature branch, Node 24, PostgreSQL 17 in Docker, before the pull
request. Automated checks: `npm test` **46 suites, 536 tests, all passing** (510 existing +
26 new: 13 tests in each of two timezone projects), `npm run check-types` clean,
`npm run lint` only the warnings that were already there, `npm run check-formatting` clean.

| Requirement | Test | Result |
|-------------|------|--------|
| FR-01 Close a group | `api.group-closing.test.ts`: `closeGroup` runs one conditional `updateMany` (`where: { id, closedAt: null }`) and logs `CLOSE_GROUP`. Manual: Settings page, "Close group", confirm in the popover; card switched to "This group is closed", Activity shows "Group closed by Alice" | Pass |
| FR-02 Reopen a group | `api.group-closing.test.ts`: `reopenGroup` clears `closedAt` only when set and logs `REOPEN_GROUP`. Manual: "Reopen group" in the banner on the Activity page; banner gone, "+" back on Expenses, Activity shows "Group reopened by Alice" | Pass |
| FR-03 Server rejects expense changes while closed | `api.group-closing.test.ts`: `createExpense`, `updateExpense`, `deleteExpense` on a closed group reject with `PRECONDITION_FAILED` and never call `activity.create` or `expense.create/update/delete`; `group-closing.test.ts`: `assertGroupOpen` throws the tRPC error with the expected message. Manual: `curl -X POST /api/trpc/groups.expenses.create` for the closed `final-demo` group returned HTTP 412 `PRECONDITION_FAILED` "This group is closed. Reopen it to add, edit or delete expenses." and the expense count stayed at 4 | Pass |
| FR-04 Closed banner and disabled controls | Manual: banner on Expenses, Activity, Settings and the expense edit page of `final-demo`; the "+" button and "Create the first one" link are hidden; the edit form shows the notice, Save is disabled and Delete is not rendered | Pass |
| FR-05 Idempotent and safe | `api.group-closing.test.ts`: closing twice fails with "already closed" and logs nothing; reopening an open group fails with "not closed"; unknown group id reported. `group-closing.test.ts`: `isGroupClosed` for open, closed, null and undefined. Manual: after close, reopen, add an expense, close again, every expense and balance was unchanged | Pass |
| NFR-01 Existing behavior unchanged | All 510 pre-existing Jest tests still pass; `createExpense` on an open group still creates the expense and logs `CREATE_EXPENSE` (new test); manual: added "Board games" $30 to the reopened group, balances updated as before | Pass |
| Demo data | `npm run seed:demo` twice: first run created `final-demo` (3 participants, 4 expenses, closed), second run printed "already exists; nothing to do" | Pass |

Problems found while implementing and how they were fixed:

- After editing `prisma/schema.prisma` the type check reported `closedAt` and the new activity
  types as unknown: the generated client under `src/generated/prisma/` was stale. Fixed by
  running `npx prisma generate` (the migration itself had applied fine).
- Prettier flagged three new files; fixed with `npm run prettier`.
- The expense form previously let a user fill everything in before the server rejected the
  save; a notice and a disabled Save button were added so the rejection is visible up front.
