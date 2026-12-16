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
import { DataTable, Column } from '@/components/shared/DataTable'
import { usePersistedTab } from '@/hooks/use-persisted-tab'
import { toast } from 'sonner'
import { Loader2, Play, Plus, RefreshCw } from 'lucide-react'
import { createTenantApi } from '@/lib/api/tenant-api'

function outcomeBadgeVariant(outcome?: string) {
  return outcome === 'passed' ? ('default' as const) : outcome === 'failed' ? ('destructive' as const) : ('outline' as const)
}

function stepBadgeVariant(status: string) {
  return status === 'passed' ? ('default' as const) : status === 'failed' ? ('destructive' as const) : ('outline' as const)
}

function ModeBadge() {
  const [mode, setMode] = useState<string | null>(null)

  useEffect(() => {
    createTenantApi()
      .getSandboxFlowTestMode()
      .then((res: any) => setMode(res.data?.mode))
      .catch(() => setMode(null))
  }, [])

  if (!mode) return null

  return (
    <Badge variant={mode === 'full' ? 'destructive' : 'outline'}>
      {mode === 'full' ? 'Full flow: signs and transmits to FIRS' : 'Stops after validate'}
    </Badge>
  )
}

function TestEditorDialog({
  test,
  open,
  onClose,
  onSaved,
  tenantId,
}: {
  test: any | null
  open: boolean
  onClose: () => void
  onSaved: () => void
  tenantId?: string
}) {
  const isEdit = !!test
  const [eventTypes, setEventTypes] = useState<string[]>([])
  const [name, setName] = useState('')
  const [eventType, setEventType] = useState('')
  const [lineCount, setLineCount] = useState('2')
  const [enabled, setEnabled] = useState(true)
  const [preview, setPreview] = useState<any>(null)
  const [previewing, setPreviewing] = useState(false)
  const [trying, setTrying] = useState(false)
  const [tryResult, setTryResult] = useState<any>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open || !tenantId) return
    const api = createTenantApi()
    api
      .getEventRouting(tenantId)
      .then((res: any) => {
        const routes = (res.data?.data?.routes as any[]) || []
        setEventTypes(Array.from(new Set(routes.map((r: any) => r.event).filter(Boolean))))
      })
      .catch(() => setEventTypes([]))

    if (test) {
      setName(test.name)
      setEventType(test.eventType)
      setLineCount(String(test.lineCount))
      setEnabled(test.enabled)
    } else {
      setName('')
      setEventType('')
      setLineCount('2')
      setEnabled(true)
    }
    setPreview(null)
    setTryResult(null)
  }, [open, test])

  const lineCountNum = parseInt(lineCount, 10)

  const handlePreview = async () => {
    if (!eventType) {
      toast.error('Select an event type first')
      return
    }
    setPreviewing(true)
    setPreview(null)
    try {
      const api = createTenantApi()
      const res = await api.previewSandboxFlowTest({ eventType, lineCount: lineCountNum })
      setPreview((res.data as any)?.data)
    } catch (err: any) {
      toast.error(err?.message || 'Preview failed')
    } finally {
      setPreviewing(false)
    }
  }

  const handleTry = async () => {
    if (!eventType) {
      toast.error('Select an event type first')
      return
    }
    setTrying(true)
    setTryResult(null)
    try {
      const api = createTenantApi()
      const res = await api.trySandboxFlowTest({ eventType, lineCount: lineCountNum })
      setTryResult((res.data as any)?.data)
    } catch (err: any) {
      toast.error(err?.message || 'Try failed')
    } finally {
      setTrying(false)
    }
  }

  const handleSave = async () => {
    if (!name.trim() || !eventType) {
      toast.error('Name and event type are required')
      return
    }
    if (!Number.isInteger(lineCountNum) || lineCountNum < 1 || lineCountNum > 50) {
      toast.error('Line count must be a whole number, 1 to 50')
      return
    }
    setSaving(true)
    try {
      const api = createTenantApi()
      if (isEdit) {
        await api.patchSandboxFlowTest(test.id, { name, eventType, lineCount: lineCountNum, enabled })
        toast.success('Test updated')
      } else {
        await api.createSandboxFlowTest({ name, eventType, lineCount: lineCountNum, enabled })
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
          <DialogDescription>Generates an invoice in your ERP's own format and runs it through your routed steps.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Standard invoice flow" />
          </div>
          <div className="space-y-1.5">
            <Label>Event Type</Label>
            <Select value={eventType} onValueChange={setEventType}>
              <SelectTrigger><SelectValue placeholder="Select event type" /></SelectTrigger>
              <SelectContent>
                {eventTypes.map((e) => (
                  <SelectItem key={e} value={e}>{e}</SelectItem>
                ))}
              </SelectContent>
            </Select>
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
                {(tryResult.steps || []).map((s: any, i: number) => (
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

function TestsTab({ canWrite, onEdit }: { canWrite: boolean; onEdit: (test: any | null) => void }) {
  const [tests, setTests] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [runningAll, setRunningAll] = useState(false)
  const [runningId, setRunningId] = useState<string | null>(null)

  const fetchTests = useCallback(async () => {
    setLoading(true)
    try {
      const api = createTenantApi()
      const res = await api.getSandboxFlowTests()
      setTests((res.data as any)?.data || [])
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load tests')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchTests()
  }, [fetchTests])

  const handleToggle = async (test: any, enabled: boolean) => {
    setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled } : t)))
    try {
      await createTenantApi().patchSandboxFlowTest(test.id, { enabled })
    } catch (err: any) {
      setTests((prev) => prev.map((t) => (t.id === test.id ? { ...t, enabled: !enabled } : t)))
      toast.error(err?.message || 'Failed to update test')
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    try {
      const res = await createTenantApi().runAllSandboxFlowTests()
      const data = (res.data as any)?.data
      toast.success(`Ran ${data?.ran ?? 0} test(s)`)
      fetchTests()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to run tests')
    } finally {
      setRunningAll(false)
    }
  }

  const handleRunOne = async (test: any) => {
    setRunningId(test.id)
    try {
      await createTenantApi().runSandboxFlowTest(test.id)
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
        <p className="text-sm text-muted-foreground">{tests.length} test(s){!canWrite && ' · read-only (owner/admin can run or change tests)'}</p>
        {canWrite && (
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
        )}
      </div>
      <div className="space-y-3">
        {tests.map((test) => (
          <Card key={test.id}>
            <CardContent className="pt-4 pb-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm">{test.name}</span>
                    <Badge variant="outline" className="text-[10px]">{test.eventType}</Badge>
                    <Badge variant="outline" className="text-[10px]">{test.lineCount} line(s)</Badge>
                    {test.lastRun && <Badge variant={outcomeBadgeVariant(test.lastRun.outcome)} className="text-[10px]">{test.lastRun.outcome}</Badge>}
                  </div>
                  {test.lastRun && (
                    <p className="text-xs text-muted-foreground">
                      Last run {new Date(test.lastRun.ranAt).toLocaleString()}
                      {test.lastRun.failedStep && ` — failed at ${test.lastRun.failedStep}`}
                    </p>
                  )}
                </div>
                {canWrite && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch checked={test.enabled} onCheckedChange={(v) => handleToggle(test, v)} />
                    <Button variant="outline" size="sm" onClick={() => handleRunOne(test)} disabled={runningId === test.id}>
                      {runningId === test.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => onEdit(test)}>Edit</Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}

function RunLogTab() {
  const [runs, setRuns] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRuns = useCallback(async () => {
    setLoading(true)
    try {
      const api = createTenantApi()
      const res = await api.getSandboxFlowTestRuns({ limit: 50 })
      setRuns((res.data as any)?.data || [])
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load run log')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRuns()
  }, [fetchRuns])

  const columns: Column<any>[] = useMemo(
    () => [
      { key: 'testName', header: 'Test', accessor: (r) => r.testName || '(unsaved try)' },
      {
        key: 'trigger',
        header: 'Trigger',
        accessor: (r) => (
          <Badge variant="outline" className="text-[10px]">
            {r.trigger === 'tenant' ? 'Tenant' : r.trigger === 'manual' ? 'Manual' : 'Schedule'}
          </Badge>
        ),
      },
      { key: 'outcome', header: 'Outcome', accessor: (r) => <Badge variant={outcomeBadgeVariant(r.outcome)}>{r.outcome}</Badge> },
      { key: 'ranAt', header: 'Ran At', accessor: (r) => new Date(r.ranAt).toLocaleString() },
    ],
    [],
  )

  return (
    <DataTable
      data={runs.map((r) => ({ ...r, id: r.id }))}
      columns={columns}
      isLoading={loading}
      emptyMessage="No runs recorded"
    />
  )
}

export function SandboxFlowTestsTab({ canWrite, tenantId }: { canWrite: boolean; tenantId?: string }) {
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingTest, setEditingTest] = useState<any | null>(null)
  const [testsKey, setTestsKey] = useState(0)
  // Distinct paramName — this component mounts inside the Sandbox page's own
  // "section" tab, which already owns the default "tab" query param for its
  // Transform/Validate/Full Workflow selector.
  const [activeTab, setActiveTab] = usePersistedTab('tests', 'flowTestsTab')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-sm text-muted-foreground">
          Your own test invoices, generated and run through your routed workflow — never sent to another tenant's account.
        </p>
        <ModeBadge />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="tests">Tests</TabsTrigger>
          <TabsTrigger value="runs">Run Log</TabsTrigger>
        </TabsList>
        <TabsContent value="tests" className="mt-4" key={testsKey}>
          <TestsTab canWrite={canWrite} onEdit={(test) => { setEditingTest(test); setEditorOpen(true) }} />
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
        tenantId={tenantId}
      />
    </div>
  )
}
