'use client'

import { useState, useMemo, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Loader2, AlertCircle, ClipboardCheck } from 'lucide-react'
import { useTenant } from '@/hooks/use-tenant'
import { Progress } from '@/components/ui/progress'
import {
  OnboardingStepper,
  NrsOAuthStep,
  NrsCredentialsStep,
  BusinessProfileStep,
  WebhookGenerateStep,
  OnboardingComplete,
} from '@/components/onboarding'
import type { OnboardingStep } from '@/components/onboarding'
import { Skeleton } from '@/components/ui/skeleton'

const STEP_KEYS = ['firs_oauth', 'firs_credentials', 'business_profile', 'webhook_generate'] as const
type StepKey = typeof STEP_KEYS[number]
const KEY_ALIAS = {
  firs_oauth: "firsProvisioning",
  firs_credentials: "firsProvisioning",
  // No backend onboarding-steps flag exists for this step yet — see the
  // businessDescription fallback in the `steps` memo below.
  business_profile: "businessProfile",
  webhook_generate: "erpConfiguration",
}
const STEP_META: Record<StepKey, { label: string; description: string }> = {
  firs_oauth: { label: 'NRS Auth', description: 'Authenticate with NRS portal' },
  firs_credentials: { label: 'Credentials', description: 'Provide NRS certificate & key' },
  business_profile: { label: 'Business Profile', description: 'Tell us more about your business' },
  webhook_generate: { label: 'Webhook', description: 'Generate webhook URL' },
}

export default function OnboardingPage() {
  const { tenantId, tenantData, onboardingSteps, isOnboardingComplete, metadata: tenantMetadata, isLoading, error, refetch } = useTenant()
  const [currentStepOverride, setCurrentStepOverride] = useState<StepKey | null>(null)
  const [onboardingProgress, setOnboardingProgress] = useState(0)
  // Set by WebhookGenerateStep right before it refetches tenant data as part
  // of its own "Complete Onboarding" → redirect flow. That refetch updates
  // the shared `tenant-me` query cache, and since this page is still
  // mounted at that point (subscribed to the same cache via useTenant()
  // above), it would otherwise immediately flip allStepsComplete to true
  // and flash the "Onboarding Complete" card below before the redirect
  // takes over. This flag suppresses that for the one case where we know
  // the redirect is already in flight.
  const [isLeavingForDashboard, setIsLeavingForDashboard] = useState(false)
  // Check if a backend step value means "completed"
  // Handles: true, { completed: true }, "completed", { status: "completed" }
  const isStepCompleted = (value: unknown): boolean => {
    if (value === true) return true
    if (typeof value === 'string') return value === 'completed'
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>
      return obj.completed === true || obj.status === 'completed'
    }
    return false
  }

  // Determine step statuses from backend onboarding steps
  // On re-login, useTenant() fetches /me which returns saved onboarding.steps — so
  // users automatically resume from where they left off.
  const steps: OnboardingStep[] = useMemo(() => {
    const overrideIndex = currentStepOverride ? STEP_KEYS.indexOf(currentStepOverride) : -1
    let foundCurrent = false
    return STEP_KEYS.map((key, index) => {
      const backendKey = KEY_ALIAS[key as keyof typeof KEY_ALIAS]
      const backendStep = onboardingSteps?.[backendKey]

      if (isStepCompleted(backendStep)) {
        return { key, ...STEP_META[key], status: 'completed' as const }
      }

      if (key === 'webhook_generate' && tenantMetadata?.webhookUrl) {
        return { key, ...STEP_META[key], status: 'completed' as const }
      }

      // No dedicated backend flag for the profile step — treat it as done once
      // the tenant record already carries a business description.
      if (key === 'business_profile' && (tenantData as any)?.businessDescription) {
        return { key, ...STEP_META[key], status: 'completed' as const }
      }

      // If the user has advanced past this step via the override, treat it as done
      // so the stepper and progress bar reflect the user's actual position.
      if (overrideIndex > index) {
        return { key, ...STEP_META[key], status: 'completed' as const }
      }

      if (!foundCurrent) {
        foundCurrent = true
        return { key, ...STEP_META[key], status: 'current' as const }
      }

      return { key, ...STEP_META[key], status: 'pending' as const }
    })
  }, [onboardingSteps, tenantMetadata, tenantData, currentStepOverride])

  const allStepsComplete = useMemo(() => steps.every(s => s.status === 'completed'), [steps])

  useEffect(() => {
    let total = steps.length,
      completed = steps.reduce((_, curr) => curr.status == 'completed' ? _ += 1 : _ += 0, 0)
    let progress = Math.floor((completed / total) * 100)
    setOnboardingProgress(progress)
  }, [steps])
  // Current active step:
  // 1. Override from user click or auto-advance after step complete
  // 2. First non-completed step from backend (resume on re-login)
  // 3. Fallback to first step
  const activeStepKey = currentStepOverride
    ?? (steps.find((s) => s.status === 'current')?.key as StepKey | undefined)
    ?? STEP_KEYS[0]

  const handleStepComplete = async () => {
    const currentIndex = STEP_KEYS.indexOf(activeStepKey)
    const nextStepKey = STEP_KEYS[currentIndex + 1] as StepKey | undefined

    if (nextStepKey) {
      setCurrentStepOverride(nextStepKey)
      refetch()
    } else {
      // Last step — await fresh data before clearing the override so the page
      // never flashes back to step 1 while the cache is still stale.
      await refetch()
      setCurrentStepOverride(null)
    }
  }

  const handleStepClick = (stepKey: string) => {
    const step = steps.find((s) => s.key === stepKey)
    if (step?.status === 'completed') {
      setCurrentStepOverride(stepKey as StepKey)
    }
  }

  // Which step is active (and whether onboarding is even still in progress)
  // isn't known until tenant data loads, so this skeletons the page shell
  // (progress card + active-step card) rather than a specific step's form.
  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6" />
            Account Onboarding
          </h1>
          <p className="text-muted-foreground">
            Complete the steps below to activate your e-invoicing account.
          </p>
        </div>

        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Progress</span>
              <Skeleton className="h-4 w-10" />
            </div>
            <Skeleton className="h-2 w-full rounded-full" />
            <div className="flex items-center justify-between gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-8 rounded-full" />
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-4">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive" className="max-w-lg mx-auto mt-8">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          Failed to load onboarding data. Please refresh the page.
        </AlertDescription>
      </Alert>
    )
  }

  if (!isLeavingForDashboard && (isOnboardingComplete || allStepsComplete)) {
    const businessName = tenantData && 'businessName' in tenantData ? (tenantData as any).businessName : undefined
    return (
      <div className="max-w-2xl mx-auto">
        <OnboardingComplete businessName={businessName} />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div className="space-y-1">
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardCheck className="h-6 w-6" />
          Account Onboarding
        </h1>
        <p className="text-muted-foreground">
          Complete the steps below to activate your e-invoicing account.
        </p>
      </div>

      {/* Progress */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Progress</span>
            <span className="font-medium">{onboardingProgress}%</span>
          </div>
          <Progress value={onboardingProgress} />
          <OnboardingStepper steps={steps} onStepClick={handleStepClick} />
        </CardContent>
      </Card>

      {/* Active Step */}
      <Card>
        <CardHeader>
          <CardTitle>{STEP_META[activeStepKey].label}</CardTitle>
          <CardDescription>{STEP_META[activeStepKey].description}</CardDescription>
        </CardHeader>
        <CardContent>
          {tenantId && activeStepKey === 'firs_oauth' && (
            <NrsOAuthStep tenantId={tenantId} onStepComplete={handleStepComplete} />
          )}
          {tenantId && activeStepKey === 'firs_credentials' && (
            <NrsCredentialsStep tenantId={tenantId} onStepComplete={handleStepComplete} />
          )}
          {tenantId && activeStepKey === 'business_profile' && (
            <BusinessProfileStep
              tenantId={tenantId}
              onStepComplete={handleStepComplete}
              businessName={(tenantData as any)?.businessName}
              email={(tenantData as any)?.contactEmail}
              telephone={(tenantData as any)?.contactPhone}
            />
          )}
          {tenantId && activeStepKey === 'webhook_generate' && (
            <WebhookGenerateStep
              tenantId={tenantId}
              onStepComplete={handleStepComplete}
              onLeaving={() => setIsLeavingForDashboard(true)}
            />
          )}
          {!tenantId && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Unable to determine your tenant ID. Please try logging out and back in.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
