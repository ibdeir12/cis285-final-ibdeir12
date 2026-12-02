'use client'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useToast } from '@/components/ui/use-toast'
import { useActiveUser } from '@/lib/hooks'
import { trpc } from '@/trpc/client'
import { Loader2, Lock, LockOpen } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useState } from 'react'

type Props = {
  group: { id: string; closedAt: Date | null }
}

/**
 * "Close group" with a confirmation popover while the group is open,
 * "Reopen group" while it is closed. Lives on the Settings page.
 */
export function CloseGroupButton({ group }: Props) {
  const isClosed = group.closedAt != null
  const { mutateAsync: close } = trpc.groups.close.useMutation()
  const { mutateAsync: reopen } = trpc.groups.reopen.useMutation()
  const utils = trpc.useUtils()
  const t = useTranslations('CloseGroupButton')
  const { toast } = useToast()
  const activeUserId = useActiveUser(group.id)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [open, setOpen] = useState(false)

  const run = async (action: 'close' | 'reopen') => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      const input = {
        groupId: group.id,
        participantId: activeUserId ?? undefined,
      }
      await (action === 'close' ? close(input) : reopen(input))
      await utils.groups.invalidate()
      setOpen(false)
    } catch {
      toast({
        title: t(`ErrorToast.${action}`),
        description: t('ErrorToast.description'),
        variant: 'destructive',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isClosed) {
    return (
      <Button
        type="button"
        variant="outline"
        disabled={isSubmitting}
        onClick={() => run('reopen')}
      >
        {isSubmitting ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <LockOpen className="w-4 h-4 mr-2" />
        )}
        {t('reopen')}
      </Button>
    )
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="secondary" title={t('close')}>
          <Lock className="w-4 h-4 mr-2" /> {t('close')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex flex-col gap-3">
        <p className="text-sm">{t('confirm')}</p>
        <Button
          type="button"
          className="flex-1"
          disabled={isSubmitting}
          onClick={() => run('close')}
        >
          {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {t('close')}
        </Button>
      </PopoverContent>
    </Popover>
  )
}
