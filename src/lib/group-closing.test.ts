import { TRPCError } from '@trpc/server'
import {
  assertGroupOpen,
  GROUP_CLOSED_MESSAGE,
  isGroupClosed,
} from './group-closing'

describe('isGroupClosed', () => {
  it('is false for an open group, a missing group and a null closedAt', () => {
    expect(isGroupClosed({ closedAt: null })).toBe(false)
    expect(isGroupClosed(null)).toBe(false)
    expect(isGroupClosed(undefined)).toBe(false)
  })

  it('is true once closedAt is set, whatever the date', () => {
    expect(isGroupClosed({ closedAt: new Date('2026-12-03') })).toBe(true)
    expect(isGroupClosed({ closedAt: new Date(0) })).toBe(true)
  })
})

describe('assertGroupOpen', () => {
  it('lets an open group through', () => {
    expect(() => assertGroupOpen({ closedAt: null })).not.toThrow()
  })

  it('rejects a closed group with a PRECONDITION_FAILED tRPC error', () => {
    const group = { closedAt: new Date('2026-12-03T10:00:00Z') }
    expect(() => assertGroupOpen(group)).toThrow(TRPCError)
    try {
      assertGroupOpen(group)
    } catch (error) {
      expect(error).toBeInstanceOf(TRPCError)
      expect((error as TRPCError).code).toBe('PRECONDITION_FAILED')
      expect((error as TRPCError).message).toBe(GROUP_CLOSED_MESSAGE)
    }
  })
})
