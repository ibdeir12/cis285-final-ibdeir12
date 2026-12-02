import { TRPCError } from '@trpc/server'
import {
  closeGroup,
  createExpense,
  deleteExpense,
  reopenGroup,
  updateExpense,
} from './api'
import { prisma } from './prisma'
import { ExpenseFormValues } from './schemas'

jest.mock('./prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
    activity: { create: jest.fn() },
    expense: {
      create: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    group: { findUnique: jest.fn(), updateMany: jest.fn() },
  },
}))

let mockIdCount = 0
jest.mock('./random', () => ({
  randomId: () => `random-id-${++mockIdCount}`,
}))

const participants = [
  { id: 'alice', name: 'Alice', groupId: 'group-1' },
  { id: 'bob', name: 'Bob', groupId: 'group-1' },
]

const openGroup = {
  id: 'group-1',
  name: 'Cabin weekend',
  information: null,
  currency: '$',
  currencyCode: 'USD',
  createdAt: new Date('2026-12-01'),
  deleteAt: null,
  closedAt: null,
  participants,
}

const closedGroup = { ...openGroup, closedAt: new Date('2026-12-03T10:00:00Z') }

const expenseFormValues: ExpenseFormValues = {
  expenseDate: new Date('2026-12-02'),
  title: 'Groceries',
  category: 0,
  amount: 6000,
  paidBy: 'alice',
  paidFor: [
    { participant: 'alice', shares: 1 },
    { participant: 'bob', shares: 1 },
  ],
  splitMode: 'EVENLY',
  saveDefaultSplittingOptions: false,
  isReimbursement: false,
  documents: [],
  notes: '',
  recurrenceRule: 'NONE',
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('closeGroup', () => {
  it('sets closedAt with a conditional update and logs CLOSE_GROUP', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })

    await closeGroup('group-1', 'alice')

    expect(prisma.group.updateMany).toHaveBeenCalledTimes(1)
    const { where, data } = jest.mocked(prisma.group.updateMany).mock
      .calls[0][0] as { where: unknown; data: { closedAt: Date } }
    expect(where).toEqual({ id: 'group-1', closedAt: null })
    expect(data.closedAt).toBeInstanceOf(Date)
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        groupId: 'group-1',
        activityType: 'CLOSE_GROUP',
        participantId: 'alice',
      }),
    })
  })

  it('refuses to close a group twice and logs nothing', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expect(closeGroup('group-1')).rejects.toThrow('already closed')
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })

  it('reports an unknown group', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    jest.mocked(prisma.group.findUnique).mockResolvedValue(null)

    await expect(closeGroup('nope')).rejects.toThrow('Invalid group ID')
  })
})

describe('reopenGroup', () => {
  it('clears closedAt only for a closed group and logs REOPEN_GROUP', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 1 })

    await reopenGroup('group-1', 'bob')

    expect(prisma.group.updateMany).toHaveBeenCalledWith({
      where: { id: 'group-1', closedAt: { not: null } },
      data: { closedAt: null },
    })
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        activityType: 'REOPEN_GROUP',
        participantId: 'bob',
      }),
    })
  })

  it('refuses to reopen a group that is not closed', async () => {
    jest.mocked(prisma.group.updateMany).mockResolvedValue({ count: 0 })
    jest.mocked(prisma.group.findUnique).mockResolvedValue(openGroup as never)

    await expect(reopenGroup('group-1')).rejects.toThrow('not closed')
    expect(prisma.activity.create).not.toHaveBeenCalled()
  })
})

describe('expense mutations on a closed group', () => {
  async function expectPreconditionFailed(promise: Promise<unknown>) {
    await expect(promise).rejects.toBeInstanceOf(TRPCError)
    await expect(promise).rejects.toMatchObject({
      code: 'PRECONDITION_FAILED',
      message: expect.stringContaining('closed'),
    })
  }

  it('createExpense is rejected before anything is written', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expectPreconditionFailed(
      createExpense(expenseFormValues, 'group-1', 'alice'),
    )
    expect(prisma.activity.create).not.toHaveBeenCalled()
    expect(prisma.expense.create).not.toHaveBeenCalled()
  })

  it('updateExpense is rejected before anything is written', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expectPreconditionFailed(
      updateExpense('group-1', 'expense-1', expenseFormValues, 'alice'),
    )
    expect(prisma.expense.findUnique).not.toHaveBeenCalled()
    expect(prisma.activity.create).not.toHaveBeenCalled()
    expect(prisma.expense.update).not.toHaveBeenCalled()
  })

  it('deleteExpense is rejected before anything is written', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(closedGroup as never)

    await expectPreconditionFailed(
      deleteExpense('group-1', 'expense-1', 'alice'),
    )
    expect(prisma.activity.create).not.toHaveBeenCalled()
    expect(prisma.expense.delete).not.toHaveBeenCalled()
  })

  it('createExpense still works for an open group', async () => {
    jest.mocked(prisma.group.findUnique).mockResolvedValue(openGroup as never)
    jest.mocked(prisma.expense.create).mockImplementation((async ({
      data,
    }: {
      data: { id: string }
    }) => ({
      id: data.id,
    })) as never)

    const expense = await createExpense(expenseFormValues, 'group-1', 'alice')

    expect(expense.id).toBeDefined()
    expect(prisma.activity.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ activityType: 'CREATE_EXPENSE' }),
    })
    expect(prisma.expense.create).toHaveBeenCalledTimes(1)
  })
})
