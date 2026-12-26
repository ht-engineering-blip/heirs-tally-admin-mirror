'use client'

import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createPlatformAdminAccountsApi } from '@/lib/api/platform-admin-accounts-api'
import type { PlatformAdminSummary } from '@/types/platform-admin'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'

const api = createPlatformAdminAccountsApi()

interface DeletePlatformAdminDialogProps {
  /** The account to delete; the dialog is closed while there is none. */
  account: PlatformAdminSummary | null
  onClose: () => void
  onDeleted: () => void
}

/** Asks for the account's email before deleting it, because it cannot be undone. */
export function DeletePlatformAdminDialog({ account, onClose, onDeleted }: DeletePlatformAdminDialogProps) {
  const [typed, setTyped] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)

  const matches = !!account && typed.trim().toLowerCase() === account.email.toLowerCase()

  const handleDelete = async () => {
    if (!account || !matches || isDeleting) return
    setIsDeleting(true)
    try {
      await api.remove(account.userId)
      toast.success(`${account.email} was permanently deleted`)
      onDeleted()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to delete account')
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <AlertDialog open={!!account} onOpenChange={(open) => !open && !isDeleting && onClose()}>
      <AlertDialogContent className="max-w-[calc(100vw-2rem)] sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {account?.firstName} {account?.lastName} permanently?</AlertDialogTitle>
          <AlertDialogDescription>
            They are signed out at once and can no longer sign in. This cannot be undone. To block them for a while,
            edit the account and set the status to Suspended instead.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <form
          id="delete-platform-admin"
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault()
            handleDelete()
          }}
        >
          <Label htmlFor="confirm-email" className="text-xs">
            Type <span className="font-semibold break-all">{account?.email}</span> to confirm
          </Label>
          <Input
            id="confirm-email"
            autoComplete="off"
            value={typed}
            disabled={isDeleting}
            onChange={(e) => setTyped(e.target.value)}
          />
        </form>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
          <Button type="submit" form="delete-platform-admin" variant="destructive" disabled={!matches || isDeleting}>
            {isDeleting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            Delete permanently
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
