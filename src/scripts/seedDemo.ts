// Demo data for the CIS 285 final project: `npm run seed:demo`.
//
// Creates the group `final-demo` ("Cabin weekend") with three participants and
// four expenses, and closes it so /groups/final-demo shows the "closed" banner
// right away. Idempotent: running it again leaves an existing group untouched.
import 'dotenv/config'
import { prisma } from '@/lib/prisma'
import { randomId } from '@/lib/random'

const GROUP_ID = 'final-demo'

async function main() {
  const existing = await prisma.group.findUnique({ where: { id: GROUP_ID } })
  if (existing) {
    console.log(
      `Group "${existing.name}" (${GROUP_ID}) already exists; nothing to do.`,
    )
    return
  }

  const participants = {
    alice: { id: randomId(), name: 'Alice' },
    bob: { id: randomId(), name: 'Bob' },
    charlie: { id: randomId(), name: 'Charlie' },
  }
  const everyone = Object.values(participants).map(({ id }) => ({
    participantId: id,
    shares: 1,
  }))

  // Amounts are in cents.
  const expenses = [
    {
      title: 'Cabin rental',
      amount: 42000,
      paidBy: participants.alice,
      date: '2026-11-27',
      categoryId: 0,
    },
    {
      title: 'Groceries',
      amount: 9630,
      paidBy: participants.bob,
      date: '2026-11-27',
      categoryId: 0,
    },
    {
      title: 'Firewood',
      amount: 2500,
      paidBy: participants.charlie,
      date: '2026-11-28',
      categoryId: 0,
    },
    {
      title: 'Gas for the drive back',
      amount: 6115,
      paidBy: participants.alice,
      date: '2026-11-29',
      categoryId: 0,
    },
  ]

  const closedAt = new Date('2026-11-30T18:00:00Z')

  await prisma.group.create({
    data: {
      id: GROUP_ID,
      name: 'Cabin weekend',
      information:
        'Demo group for the CIS 285 final project feature "Close a group". ' +
        'The group is closed: try adding an expense, then reopen it from Settings.',
      currency: '$',
      currencyCode: 'USD',
      closedAt,
      participants: {
        createMany: { data: Object.values(participants) },
      },
      expenses: {
        create: expenses.map((expense) => ({
          id: randomId(),
          title: expense.title,
          amount: expense.amount,
          expenseDate: new Date(expense.date),
          categoryId: expense.categoryId,
          paidById: expense.paidBy.id,
          paidFor: { createMany: { data: everyone } },
        })),
      },
      activities: {
        create: [
          ...expenses.map((expense, index) => ({
            id: randomId(),
            activityType: 'CREATE_EXPENSE' as const,
            participantId: expense.paidBy.id,
            data: expense.title,
            time: new Date(`${expense.date}T12:0${index}:00Z`),
          })),
          {
            id: randomId(),
            activityType: 'CLOSE_GROUP' as const,
            participantId: participants.alice.id,
            time: closedAt,
          },
        ],
      },
    },
  })

  console.log(
    `Created group "Cabin weekend" (${GROUP_ID}) with 3 participants and ${expenses.length} expenses, closed.`,
  )
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
