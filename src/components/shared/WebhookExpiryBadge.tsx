'use client'

import { differenceInCalendarDays, format } from 'date-fns'
import { cn } from '@/lib/utils'

interface WebhookExpiryBadgeProps {
  expiresAt: string | null
  isExpired?: boolean
  remainingDays?: number | null
  className?: string
  /** Show just the date ("dd/mm/yyyy") instead of "Expires on dd/mm/yyyy" once it's confirmed not expiring soon. */
  dateOnly?: boolean
}

/**
 * Status badge for an expiring credential's lifespan — red once expired,
 * amber inside the last 7 days, green otherwise, muted when there's no
 * expiration. Originally built for webhook secrets (whose isExpired/
 * remainingDays come precomputed from the backend); API keys only return
 * expiresAt, so isExpired/remainingDays are optional and derived from it
 * when omitted. Uses the same success/warning/destructive/muted tokens
 * StatusBadge does rather than inventing new colors.
 */
export function WebhookExpiryBadge({ expiresAt, isExpired, remainingDays, className, dateOnly }: WebhookExpiryBadgeProps) {
  if (isExpired === undefined) {
    isExpired = !!expiresAt && new Date(expiresAt).getTime() < Date.now()
  }
  if (remainingDays === undefined) {
    remainingDays = expiresAt ? differenceInCalendarDays(new Date(expiresAt), new Date()) : null
  }

  if (isExpired) {
    return (
      <span className={cn('status-badge bg-destructive/10 text-destructive', className)}>
        Expired
      </span>
    )
  }

  if (!expiresAt) {
    return (
      <span className={cn('status-badge bg-muted text-muted-foreground', className)}>
        No expiration
      </span>
    )
  }

  if (remainingDays !== null && remainingDays <= 7) {
    return (
      <span className={cn('status-badge bg-warning/10 text-warning', className)}>
        Expires in {remainingDays} {remainingDays === 1 ? 'day' : 'days'}
      </span>
    )
  }

  return (
    <span className={cn('status-badge bg-success/10 text-success', className)}>
      {dateOnly ? '' : 'Expires on '}
      {format(new Date(expiresAt), 'dd/MM/yyyy')}
    </span>
  )
}
