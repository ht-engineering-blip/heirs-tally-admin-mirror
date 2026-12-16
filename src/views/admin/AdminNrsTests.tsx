'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import { AlertCircle, Loader2, Play, Plus, RefreshCw } from 'lucide-react'
import {
  createNrsTestsApi,
  type NrsTest,
  type NrsTestRun,
  type TestSchedule,
} from '@/lib/api/nrs-tests-api'

function outcomeBadgeVariant(outcome?: string) {
  switch (outcome) {
    case 'passed':
      return 'default' as const
    case 'rejected':
      return 'destructive' as const
    case 'unavailable':
      return 'outline' as const
    default:
      return 'outline' as const
  }
}

function changeBadge(change?: string) {
  if (!change || change === 'first_result') return null
  const map: Record<string, { label: string; variant: 'destructive' | 'default' | 'secondary' }> = {
    started_failing: { label: 'Started failing', variant: 'destructive' },
    started_passing: { label: 'Started passing', variant: 'default' },
    error_changed: { label: 'Error changed', variant: 'secondary' },
  }
  const entry = map[change]
  if (!entry) return null
  return <Badge variant={entry.variant} className="text-[10px]">{entry.label}</Badge>
}

// ===== Schedule control =====

function ScheduleCard() {
  const [schedule, setSchedule] = useState<TestSchedule | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [intervalInput, setIntervalInput] = useState('6')

  const fetchSchedule = useCallback(async () => {
    setLoading(true)
    try {
      const api = createNrsTestsApi()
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
      const api = createNrsTestsApi()
      const res = await api.updateSchedule({ enabled })
      setSchedule(res)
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
      const api = createNrsTestsApi()
      const res = await api.updateSchedule({ intervalHours: hours })
      setSchedule(res)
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
            <Input
              type="number"
              min={1}
              max={168}
              value={intervalInput}
              onChange={(e) => setIntervalInput(e.target.value)}
              className="w-24"
            />
            <span className="text-sm text-muted-foreground">hours</span>
            <Button size="sm" variant="outline" onClick={handleSaveInterval} disabled={saving}>Save</Button>
          </div>
          <span className="text-sm text-muted-foreground">
            {schedule?.enabled && schedule?.nextRunAt
              ? `Next run: ${new Date(schedule.nextRunAt).toLocaleString()}`
              : 'Paused'}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

// ===== Add/Edit test dialog =====

function TestEditorDialog({
  test,
  open,
  onClose,
  onSaved,
}: {
  test: NrsTest | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = !!test
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [payloadJson, setPayloadJson] = useState('{\n  "invoice_type_code": "396"\n}')
  const [enabled, setEnabled] = useState(true)
  const [trying, setTrying] = useState(false)
  const [tryResult, setTryResult] = useState<any>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    if (test) {
      setName(test.name)
      setDescription(test.description || '')
      setPayloadJson(JSON.stringify(test.payload, null, 2))
      setEnabled(test.enabled)
    } else {
      setName('')
      setDescription('')
      setPayloadJson('{\n  "invoice_type_code": "396"\n}')
      setEnabled(true)
    }
    setTryResult(null)
  }, [open, test])

  const parsePayload = (): any | null => {
    try {
      return JSON.parse(payloadJson)
    } catch {
      return null
    }
  }

  const handleTry = async () => {
    const payload = parsePayload()
    if (payload === null) {
      toast.error('Payload is invalid JSON')
      return
    }
    setTrying(true)
    setTryResult(null)
    try {
      const api = createNrsTestsApi()
      const res = await api.tryTest({ payload })
      setTryResult(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Try failed')
    } finally {
      setTrying(false)
    }
  }

  const handleSave = async () => {
    const payload = parsePayload()
    if (payload === null) {
      toast.error('Payload is invalid JSON')
      return
    }
    if (!name.trim()) {
      toast.error('Name is required')
      return
    }
    if (!payload.invoice_type_code) {
      toast.error('payload.invoice_type_code is required')
      return
    }
    setSaving(true)
    try {
      const api = createNrsTestsApi()
      if (isEdit) {
        await api.patchTest(test!.id, { name, description, payload, enabled })
        toast.success('Test updated — saving a new payload resets its baseline')
      } else {
        await api.createTest({ name, description, payload, enabled })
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
          <DialogTitle>{isEdit ? `Edit Test — ${test?.name}` : 'Add NRS Test Invoice'}</DialogTitle>
          <DialogDescription>
            Sent to FIRS's validate endpoint exactly as stored — no clean-up, no auto-fix, no retries.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Standard invoice, VAT 7.5%" />
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Two goods lines, NGN" />
          </div>
          <div className="space-y-1.5">
            <Label>Payload (JSON)</Label>
            <Textarea
              value={payloadJson}
              onChange={(e) => setPayloadJson(e.target.value)}
              rows={10}
              className="font-mono text-xs"
            />
            <p className="text-xs text-muted-foreground">Invoice type is read from payload.invoice_type_code.</p>
          </div>
          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label className="text-sm">Enabled</Label>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleTry} disabled={trying}>
            {trying ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Play className="w-4 h-4 mr-2" />}
            Try
          </Button>
          {tryResult && (
            <div className="p-3 rounded-lg border bg-muted/30 space-y-1 text-xs">
              <Badge variant={outcomeBadgeVariant(tryResult.outcome)}>{tryResult.outcome}</Badge>
              {tryResult.errorText && <p className="font-mono text-destructive">{tryResult.errorText}</p>}
            </div>
          )}
          {isEdit && (
            <div className="p-2 rounded-lg border border-warning/30 bg-warning/5 text-xs text-warning flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              Saving a changed payload resets this test's baseline — its next run will be a first result, not a change.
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

// ===== Tests list =====

function TestsTab({ onEdit }: { onEdit: (test: NrsTest | null) => void }) {
  const [tests, setTests] = useState<NrsTest[]>([])
  const [loading, setLoading] = useState(true)
  const [runningAll, setRunningAll] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)

  const fetchTests = useCallback(async () => {
    setLoading(true)
    try {
      const api = createNrsTestsApi()
      const res = await api.getTests()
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

  const handleToggle = async (test: NrsTest, enabled: boolean) => {
    setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled } : t)))
    try {
      const api = createNrsTestsApi()
      await api.patchTest(test.id, { enabled })
    } catch (err: any) {
      setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled: !enabled } : t)))
      toast.error(err?.message || 'Failed to update test')
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    try {
      const api = createNrsTestsApi()
      const res = await api.runAll()
      toast.success(`Ran ${res.data.ran} test(s), ${res.data.changed} changed`)
      fetchTests()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to run tests')
    } finally {
      setRunningAll(false)
    }
  }

  const handleRunOne = async (test: NrsTest) => {
    setRunningId(test.id)
    try {
      const api = createNrsTestsApi()
      await api.runOne(test.id)
      toast.success(`${test.name} run complete`)
      fetchTests()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to run test')
    } finally {
      setRunningId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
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
                    <Badge variant="outline" className="text-[10px]">{test.invoiceTypeCode}</Badge>
                    {test.lastRun && (
                      <Badge variant={outcomeBadgeVariant(test.lastRun.outcome)} className="text-[10px]">
                        {test.lastRun.outcome}
                      </Badge>
                    )}
                    {changeBadge(test.lastRun?.change)}
                  </div>
                  {test.description && <p className="text-xs text-muted-foreground">{test.description}</p>}
                  {test.lastRun && (
                    <p className="text-xs text-muted-foreground">
                      Last run {new Date(test.lastRun.ranAt).toLocaleString()}
                      {test.lastRun.errorText && ` — ${test.lastRun.errorText}`}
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
  const [runs, setRuns] = useState<NrsTestRun[]>([])
  const [loading, setLoading] = useState(true)
  const [changesOnly, setChangesOnly] = useState(false)
  const [outcome, setOutcome] = useState<string>('all')

  const fetchRuns = useCallback(async () => {
    setLoading(true)
    try {
      const api = createNrsTestsApi()
      const res = await api.getRuns({
        changesOnly: changesOnly || undefined,
        outcome: outcome !== 'all' ? (outcome as any) : undefined,
        limit: 50,
      })
      setRuns(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load run log')
    } finally {
      setLoading(false)
    }
  }, [changesOnly, outcome])

  useEffect(() => {
    fetchRuns()
  }, [fetchRuns])

  const columns: Column<NrsTestRun & { id: string }>[] = useMemo(
    () => [
      { key: 'testName', header: 'Test', accessor: (r) => r.testName },
      { key: 'ranAt', header: 'Ran At', accessor: (r) => new Date(r.ranAt).toLocaleString() },
      { key: 'trigger', header: 'Trigger', accessor: (r) => <Badge variant="outline" className="text-[10px]">{r.trigger}</Badge> },
      { key: 'outcome', header: 'Outcome', accessor: (r) => <Badge variant={outcomeBadgeVariant(r.outcome)}>{r.outcome}</Badge> },
      { key: 'change', header: 'Change', accessor: (r) => changeBadge(r.change) || '—' },
      { key: 'errorText', header: 'Message', accessor: (r) => <span className="font-mono text-xs">{r.errorText || '—'}</span> },
    ],
    [],
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Switch checked={changesOnly} onCheckedChange={setChangesOnly} />
          <Label className="text-sm">Changes only</Label>
        </div>
        <Select value={outcome} onValueChange={setOutcome}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All outcomes</SelectItem>
            <SelectItem value="passed">Passed</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="unavailable">Unavailable</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DataTable
        data={runs.map((r) => ({ ...r, id: r.id }))}
        columns={columns}
        isLoading={loading}
        emptyMessage="No runs recorded"
      />
    </div>
  )
}

// ===== Page =====

export default function AdminNrsTests() {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTest, setEditingTest] = useState<NrsTest | null>(null)
  const [testsKey, setTestsKey] = useState(0)
  const [activeTab, setActiveTab] = usePersistedTab('tests')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">NRS Test Invoices</h1>
        <p className="text-sm text-muted-foreground">
          Known-good invoices validated against FIRS on a schedule, to catch NRS rule changes before tenants' invoices fail.
        </p>
      </div>

      <ScheduleCard />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="tests">Tests</TabsTrigger>
          <TabsTrigger value="runs">Run Log</TabsTrigger>
        </TabsList>
        <TabsContent value="tests" className="mt-4" key={testsKey}>
          <TestsTab
            onEdit={(test) => {
              setEditingTest(test)
              setEditorOpen(true)
            }}
          />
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
