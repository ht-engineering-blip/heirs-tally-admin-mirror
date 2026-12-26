'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { signOut } from 'next-auth/react'
import { Loader2, LogOut } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { endTenantLogin } from '@/lib/auth/end-tenant-login'

interface LogoutDialogProps {
  callbackUrl?: string
  children: React.ReactNode
}

export function LogoutDialog({ callbackUrl = '/auth/login', children }: LogoutDialogProps) {
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const queryClient = useQueryClient()

  const handleLogout = async () => {
    setIsLoggingOut(true)
    await endTenantLogin()
    queryClient.clear()
    await signOut({ callbackUrl })
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        {isLoggingOut ? (
          <div className="flex flex-col items-center justify-center py-6 gap-4">
            <Loader2 className="w-8 h-8 text-primary animate-spin" />
            <p className="text-sm text-muted-foreground font-medium">Signing you out</p>
          </div>
        ) : (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Are you sure you want to log out?</AlertDialogTitle>
              <AlertDialogDescription>
                You will be signed out and redirected to the login page.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleLogout}>
                <LogOut className="w-4 h-4 mr-2" />
                Log out
              </AlertDialogAction>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  )
}
