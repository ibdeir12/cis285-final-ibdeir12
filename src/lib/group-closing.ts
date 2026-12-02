import { TRPCError } from '@trpc/server'

/** The part of a group the closing rules need. */
export type ClosableGroup = { closedAt: Date | null }

export const GROUP_CLOSED_MESSAGE =
  'This group is closed. Reopen it to add, edit or delete expenses.'

/** A group is closed while `closedAt` is set; reopening clears it. */
export function isGroupClosed(group: ClosableGroup | null | undefined) {
  return group?.closedAt != null
}

/**
 * Guards every expense mutation. Thrown as a tRPC error so the client gets a
 * 412 with a readable message instead of a generic 500.
 */
export function assertGroupOpen(group: ClosableGroup) {
  if (isGroupClosed(group)) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: GROUP_CLOSED_MESSAGE,
    })
  }
}
