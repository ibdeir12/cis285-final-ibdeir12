# AI log

How AI tools were used for the final project, as in Labs 6-9: the key prompts and what came back.
Prompts are quoted; everything produced was reviewed, run and tested before being kept.

## Step 2, Part A: diagrams of the existing system

**Prompt.** "Read `prisma/schema.prisma` and write a PlantUML class diagram of all models, enums
and relationships, with multiplicities and the cascade rules. Then read `src/app/api/trpc`,
`src/trpc`, `src/lib` and `src/app/groups` and write a PlantUML component diagram of the existing
architecture: browser, Next.js pages and components, the tRPC layer, shared logic, Prisma and
PostgreSQL, with arrows showing which layer calls which."

**Produced.** `design/final/architecture.puml` and `design/final/data-model.puml`, plus the two
explanatory paragraphs and the "add an expense" request trace in section 1 of
`docs/final/feature-plan.md`. The trace was checked against
`src/app/groups/[groupId]/expenses/create-expense-form.tsx`,
`src/trpc/routers/groups/expenses/create.procedure.ts` and `createExpense()` in `src/lib/api.ts`.

## Step 2, Part B: choosing and planning the feature

**Prompt.** "From the feature table (F1-F5), recommend one feature for a two-week project and
explain the trade-off. Then find every existing file the feature touches, and write
`docs/final/feature-plan.md` with the given outline: files to change, 3-5 functional requirements
with Given/When/Then acceptance criteria, one non-functional requirement, out-of-scope items, and
a design (database, API, UI, sequence diagram)."

**Produced.** Recommendation F1 (Close a group), because it is self-contained (one nullable
column), exercises the full stack (migration, two tRPC procedures, server-side guard in three
existing procedures, a banner and a button) and gives a clear "invalid input rejected" demo: an
expense submitted to a closed group is refused by the server. The AI reused the existing
`deleteAt` / `DeleteGroupNotice` / `DeleteGroupButton` pattern as the model for `closedAt`,
`ClosedGroupNotice` and `CloseGroupButton`. The plan and `design/final/sequence.puml` were
written from that.

**Review prompt (second pass).** "Review `docs/final/feature-plan.md` as a grader: are the FRs
testable, is anything in the design inconsistent with the code, what is missing?"

**Applied suggestions.** Added FR-05 (idempotent close/reopen with a conditional `updateMany`,
mirroring `scheduleGroupDeletion()`), made explicit that group settings stay editable while
closed so the group can be reopened, and stated that the server guard runs before `logActivity()`
so a rejected request leaves no activity row.

## Step 3: implementation

**Prompt.** The Step 3 prompt from the assignment, with `<uniqname>` filled in, followed by:
"Follow the existing patterns exactly: `scheduleGroupDeletion`/`restoreGroup` in `src/lib/api.ts`
for the two new mutations, `DeleteGroupNotice` and `DeleteGroupButton` for the UI, and the
`jest.mock('./prisma')` style of `src/lib/api.test.ts` for the tests."

**Produced.** The migration `20261202002726_add_group_closed_at`, `src/lib/group-closing.ts`,
`closeGroup()`/`reopenGroup()` and the three guards in `src/lib/api.ts`, the `groups.close`
and `groups.reopen` procedures, `ClosedGroupNotice`, `CloseGroupButton`, the Settings card,
the hidden create button and disabled expense form while closed, the two Activity sentences,
the English strings, `src/scripts/seedDemo.ts` with the `seed:demo` script, and 13 Jest tests
in `src/lib/group-closing.test.ts` and `src/lib/api.group-closing.test.ts`.

**What went wrong and was fixed.** The first type check failed because the generated Prisma
client was stale after the schema change (`npx prisma generate` fixed it); Prettier flagged
three new files; and the first version of the expense form let a user fill in an expense
before the server rejected it, so a notice and a disabled Save button were added. The full
"Test results" table is in `docs/final/feature-plan.md`.

## Step 4: verification

**Prompt.** "Verify every FR in the plan against the running app and the test suite, record
how each was checked in a Test results table in `docs/final/feature-plan.md`, and do not mark
anything as passed that was not actually run."

**Produced.** Section 5 of the feature plan: 46 suites / 536 tests passing, type check
clean, lint with only the warnings that were already there, the direct `curl` call that got
HTTP 412 from the server for the closed group, and the manual close, reopen, add expense,
close-again round trip on `/groups/final-demo`.
