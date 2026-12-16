'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { DataTable, Column } from '@/components/shared'
import { usePersistedTab } from '@/hooks/use-persisted-tab'
import { toast } from 'sonner'
import { Loader2, Play, Plus, RefreshCw } from 'lucide-react'
import { getAdminApiClient } from '@/lib/api/client'
import {
  createFlowTestsApi,
  type FlowTest,
  type FlowTestMode,
  type FlowTestPreview,
  type FlowTestRun,
} from '@/lib/api/flow-tests-api'

function outcomeBadgeVariant(outcome?: string) {
  return outcome === 'passed' ? ('default' as const) : outcome === 'failed' ? ('destructive' as const) : ('outline' as const)
}

function stepBadgeVariant(status: string) {
  return status === 'passed' ? ('default' as const) : status === 'failed' ? ('destructive' as const) : ('outline' as const)
}

function ModeBadge() {
  const [mode, setMode] = useState<FlowTestMode | null>(null)

  useEffect(() => {
    createFlowTestsApi()
      .getMode()
      .then((res) => setMode(res.mode))
      .catch(() => setMode(null))
  }, [])

  if (!mode) return null

  return (
    <Badge variant={mode === 'full' ? 'destructive' : 'outline'}>
      {mode === 'full' ? 'Full flow: signs and transmits to FIRS' : 'Stops after validate'}
    </Badge>
  )
}

// ===== Schedule =====

function ScheduleCard() {
  const [schedule, setSchedule] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [intervalInput, setIntervalInput] = useState('6')

  const fetchSchedule = useCallback(async () => {
    setLoading(true)
    try {
      const api = createFlowTestsApi()
      const res = await api.getSchedule()
      setSchedule(res)
      setIntervalInput(String(res.intervalHours || 6))
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load schedule')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchSchedule()
  }, [fetchSchedule])

  const handleToggle = async (enabled: boolean) => {
    setSaving(true)
    try {
      const api = createFlowTestsApi()
      setSchedule(await api.updateSchedule({ enabled }))
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update schedule')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveInterval = async () => {
    const hours = parseInt(intervalInput, 10)
    if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
      toast.error('Interval must be a whole number of hours, 1 to 168')
      return
    }
    setSaving(true)
    try {
      const api = createFlowTestsApi()
      setSchedule(await api.updateSchedule({ intervalHours: hours }))
      toast.success('Schedule updated')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update schedule')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <Card><CardContent className="pt-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></CardContent></Card>

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Schedule</CardTitle>
        <CardDescription>Runs every 6 hours until a schedule is saved here.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <Switch checked={!!schedule?.enabled} onCheckedChange={handleToggle} disabled={saving} />
            <span className="text-sm">{schedule?.enabled ? 'Enabled' : 'Paused'}</span>
          </div>
          <div className="flex items-center gap-2">
            <Input type="number" min={1} max={168} value={intervalInput} onChange={(e) => setIntervalInput(e.target.value)} className="w-24" />
            <span className="text-sm text-muted-foreground">hours</span>
            <Button size="sm" variant="outline" onClick={handleSaveInterval} disabled={saving}>Save</Button>
          </div>
          <span className="text-sm text-muted-foreground">
            {schedule?.enabled && schedule?.nextRunAt ? `Next run: ${new Date(schedule.nextRunAt).toLocaleString()}` : 'Paused'}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

// ===== Add/Edit dialog =====

function TestEditorDialog({
  test,
  open,
  onClose,
  onSaved,
}: {
  test: FlowTest | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = !!test
  const [tenants, setTenants] = useState<{ tenantId: string; businessName: string }[]>([])
  const [eventTypes, setEventTypes] = useState<string[]>([])
  const [name, setName] = useState('')
  const [tenantId, setTenantId] = useState('')
  const [eventType, setEventType] = useState('')
  const [lineCount, setLineCount] = useState('2')
  const [enabled, setEnabled] = useState(true)
  const [preview, setPreview] = useState<FlowTestPreview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [trying, setTrying] = useState(false)
  const [tryResult, setTryResult] = useState<FlowTestRun | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    getAdminApiClient()
      .v1.tenants.get({ query: { limit: 100 } as any })
      .then((res: any) => {
        const data = (res.data?.data as any[]) || []
        setTenants(data.map((t) => ({ tenantId: t.tenantId, businessName: t.businessName })))
      })
      .catch(() => setTenants([]))

    if (test) {
      setName(test.name)
      setTenantId(test.tenantId)
      setEventType(test.eventType)
      setLineCount(String(test.lineCount))
      setEnabled(test.enabled)
    } else {
      setName('')
      setTenantId('')
      setEventType('')
      setLineCount('2')
      setEnabled(true)
    }
    setPreview(null)
    setTryResult(null)
  }, [open, test])

  useEffect(() => {
    if (!tenantId) {
      setEventTypes([])
      return
    }
    ;(getAdminApiClient() as any).v1.admin.tenants[tenantId]['event-routing']
      .get()
      .then((res: any) => {
        const routes = (res.data?.data?.routes as any[]) || []
        setEventTypes(Array.from(new Set(routes.map((r) => r.event).filter(Boolean))))
      })
      .catch(() => setEventTypes([]))
  }, [tenantId])

  const lineCountNum = parseInt(lineCount, 10)

  const handlePreview = async () => {
    if (!tenantId || !eventType) {
      toast.error('Select a tenant and event type first')
      return
    }
    setPreviewing(true)
    setPreview(null)
    try {
      const api = createFlowTestsApi()
      const res = await api.preview({ tenantId, eventType, lineCount: lineCountNum })
      setPreview(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Preview failed')
    } finally {
      setPreviewing(false)
    }
  }

  const handleTry = async () => {
    if (!tenantId || !eventType) {
      toast.error('Select a tenant and event type first')
      return
    }
    setTrying(true)
    setTryResult(null)
    try {
      const api = createFlowTestsApi()
      const res = await api.tryTest({ tenantId, eventType, lineCount: lineCountNum })
      setTryResult(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Try failed')
    } finally {
      setTrying(false)
    }
  }

  const handleSave = async () => {
    if (!name.trim() || !tenantId || !eventType) {
      toast.error('Name, tenant and event type are required')
      return
    }
    if (!Number.isInteger(lineCountNum) || lineCountNum < 1 || lineCountNum > 50) {
      toast.error('Line count must be a whole number, 1 to 50')
      return
    }
    setSaving(true)
    try {
      const api = createFlowTestsApi()
      if (isEdit) {
        await api.patchTest(test!.id, { name, eventType, lineCount: lineCountNum, enabled })
        toast.success('Test updated')
      } else {
        await api.createTest({ name, tenantId, eventType, lineCount: lineCountNum, enabled })
        toast.success('Test added')
      }
      onSaved()
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save test')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit Test — ${test?.name}` : 'Add Flow Test'}</DialogTitle>
          <DialogDescription>Generates an invoice in the tenant's own ERP format and runs it through their routed steps.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme credit note" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Tenant</Label>
              <Select value={tenantId} onValueChange={setTenantId} disabled={isEdit}>
                <SelectTrigger><SelectValue placeholder="Select tenant" /></SelectTrigger>
                <SelectContent>
                  {tenants.map((t) => (
                    <SelectItem key={t.tenantId} value={t.tenantId}>{t.businessName}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Event Type</Label>
              <Select value={eventType} onValueChange={setEventType} disabled={!tenantId}>
                <SelectTrigger><SelectValue placeholder="Select event type" /></SelectTrigger>
                <SelectContent>
                  {eventTypes.map((e) => (
                    <SelectItem key={e} value={e}>{e}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Line Count (1–50)</Label>
            <Input type="number" min={1} max={50} value={lineCount} onChange={(e) => setLineCount(e.target.value)} className="w-32" />
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label className="text-sm">Enabled</Label>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handlePreview} disabled={previewing}>
              {previewing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
              Preview
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleTry} disabled={trying}>
              {trying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
              Try
            </Button>
          </div>

          {preview && (
            <div className="p-3 rounded-lg border bg-muted/30 space-y-1">
              <p className="text-xs text-muted-foreground">
                Taxable: {preview.taxExclusiveAmount} · Tax: {preview.taxAmount} · Payable: {preview.payableAmount}
              </p>
              <pre className="text-xs font-mono overflow-auto max-h-[200px] whitespace-pre-wrap">
                {JSON.stringify(preview.payload, null, 2)}
              </pre>
            </div>
          )}

          {tryResult && (
            <div className="p-3 rounded-lg border bg-muted/30 space-y-2">
              <Badge variant={outcomeBadgeVariant(tryResult.outcome)}>{tryResult.outcome}</Badge>
              <div className="space-y-1">
                {tryResult.steps.map((s, i) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="font-mono">{s.document}/{s.step}</span>
                    <Badge variant={stepBadgeVariant(s.status)} className="text-[10px]">{s.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            {isEdit ? 'Save Changes' : 'Add Test'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ===== Tests tab =====

function TestsTab({ onEdit }: { onEdit: (test: FlowTest | null) => void }) {
  const [tests, setTests] = useState<FlowTest[]>([])
  const [loading, setLoading] = useState(true)
  const [runningAll, setRunningAll] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)

  const fetchTests = useCallback(async () => {
    setLoading(true)
    try {
      const res = await createFlowTestsApi().getTests()
      setTests(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load tests')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchTests()
  }, [fetchTests])

  const handleToggle = async (test: FlowTest, enabled: boolean) => {
    setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled } : t)))
    try {
      await createFlowTestsApi().patchTest(test.id, { enabled })
    } catch (err: any) {
      setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled: !enabled } : t)))
      toast.error(err?.message || 'Failed to update test')
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    try {
      const res = await createFlowTestsApi().runAll()
      toast.success(`Ran ${res.data.ran} test(s), ${res.data.failed} failed`)
      fetchTests()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to run tests')
    } finally {
      setRunningAll(false)
    }
  }

  const handleRunOne = async (test: FlowTest) => {
    setRunningId(test.id)
    try {
      await createFlowTestsApi().runOne(test.id)
      toast.success(`${test.name} run complete`)
      fetchTests()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to run test')
    } finally {
      setRunningId(null)
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{tests.length} test(s)</p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleRunAll} disabled={runningAll}>
            {runningAll ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />}
            Run All Now
          </Button>
          <Button size="sm" onClick={() => onEdit(null)}>
            <Plus className="w-4 h-4 mr-2" />
            Add Test
          </Button>
        </div>
      </div>
      <div className="space-y-3">
        {tests.map((test) => (
          <Card key={test.id}>
            <CardContent className="pt-4 pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{test.name}</span>
                    <Badge variant="outline" className="text-[10px]">{test.tenantId}</Badge>
                    <Badge variant="outline" className="text-[10px]">{test.eventType}</Badge>
                    <Badge variant="outline" className="text-[10px]">{test.lineCount} line(s)</Badge>
                    {test.lastRun && <Badge variant={outcomeBadgeVariant(test.lastRun.outcome)} className="text-[10px]">{test.lastRun.outcome}</Badge>}
                  </div>
                  {test.lastRun && (
                    <p className="text-xs text-muted-foreground">
                      Last run {new Date(test.lastRun.ranAt).toLocaleString()}
                      {test.lastRun.failedStep && ` — failed at ${test.lastRun.failedStep}`}
                      {test.lastRun.message && `: ${test.lastRun.message}`}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Switch checked={test.enabled} onCheckedChange={(v) => handleToggle(test, v)} />
                  <Button variant="outline" size="sm" onClick={() => handleRunOne(test)} disabled={runningId === test.id}>
                    {runningId === test.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => onEdit(test)}>Edit</Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

// ===== Run log =====

function RunLogTab() {
  const [runs, setRuns] = useState<FlowTestRun[]>([])
  const [loading, setLoading] = useState(true)
  const [outcome, setOutcome] = useState('all')
  const [expanded, setExpanded] = useState<string | null>(null)

  const fetchRuns = useCallback(async () => {
    setLoading(true)
    try {
      const res = await createFlowTestsApi().getRuns({ outcome: outcome !== 'all' ? (outcome as any) : undefined, limit: 50 })
      setRuns(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load run log')
    } finally {
      setLoading(false)
    }
  }, [outcome])

  useEffect(() => {
    fetchRuns()
  }, [fetchRuns])

  const columns: Column<FlowTestRun & { id: string }>[] = useMemo(
    () => [
      { key: 'testName', header: 'Test', accessor: (r) => r.testName || '(unsaved try)' },
      { key: 'tenantId', header: 'Tenant', accessor: (r) => r.tenantId },
      { key: 'trigger', header: 'Trigger', accessor: (r) => <Badge variant="outline" className="text-[10px]">{r.trigger === 'manual' ? 'Manual' : r.trigger === 'schedule' ? 'Schedule' : r.trigger}</Badge> },
      { key: 'outcome', header: 'Outcome', accessor: (r) => <Badge variant={outcomeBadgeVariant(r.outcome)}>{r.outcome}</Badge> },
      { key: 'ranAt', header: 'Ran At', accessor: (r) => new Date(r.ranAt).toLocaleString() },
    ],
    [],
  )

  return (
    <div className="space-y-4">
      <Select value={outcome} onValueChange={setOutcome}>
        <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All outcomes</SelectItem>
          <SelectItem value="passed">Passed</SelectItem>
          <SelectItem value="failed">Failed</SelectItem>
        </SelectContent>
      </Select>
      <DataTable
        data={runs.map((r) => ({ ...r, id: r.id }))}
        columns={columns}
        isLoading={loading}
        onRowClick={(r) => setExpanded(expanded === r.id ? null : r.id)}
        emptyMessage="No runs recorded"
      />
      {expanded && (
        <Card>
          <CardContent className="pt-4 space-y-2">
            {runs.find((r) => r.id === expanded)?.steps.map((s, i) => (
              <div key={i} className="flex items-center justify-between text-xs p-2 rounded border">
                <span className="font-mono">{s.document}/{s.step}</span>
                <div className="flex items-center gap-2">
                  {s.message && <span className="text-muted-foreground">{s.message}</span>}
                  <Badge variant={stepBadgeVariant(s.status)} className="text-[10px]">{s.status}</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ===== Page =====

export default function AdminFlowTests() {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTest, setEditingTest] = useState<FlowTest | null>(null)
  const [testsKey, setTestsKey] = useState(0)
  const [activeTab, setActiveTab] = usePersistedTab('tests')

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Flow Tests</h1>
          <p className="text-sm text-muted-foreground">
            Generated invoices run through a tenant's own routed workflow — the same transform and FIRS code as real invoices.
          </p>
        </div>
        <ModeBadge />
      </div>

      <ScheduleCard />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="tests">Tests</TabsTrigger>
          <TabsTrigger value="runs">Run Log</TabsTrigger>
        </TabsList>
        <TabsContent value="tests" className="mt-4" key={testsKey}>
          <TestsTab onEdit={(test) => { setEditingTest(test); setEditorOpen(true) }} />
        </TabsContent>
        <TabsContent value="runs" className="mt-4">
          <RunLogTab />
        </TabsContent>
      </Tabs>

      <TestEditorDialog
        test={editingTest}
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={() => setTestsKey((k) => k + 1)}
      />
    </div>
  )
}
