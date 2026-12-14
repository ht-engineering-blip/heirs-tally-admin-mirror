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
import { toast } from 'sonner'
import { AlertCircle, CheckCircle2, Loader2, Plus, Trash2, Wrench } from 'lucide-react'
import {
  createAutoFixApi,
  type AutoFixError,
  type FixAction,
  type FixActionOp,
  type FixRule,
  type FixScope,
} from '@/lib/api/auto-fix-api'
import { cn } from '@/lib/utils'

const ACTION_OPS: { value: FixActionOp; label: string }[] = [
  { value: 'set_case', label: 'Change letter case' },
  { value: 'trim', label: 'Trim surrounding spaces' },
  { value: 'strip_chars', label: 'Strip characters' },
  { value: 'parse_number', label: 'Parse text as number' },
  { value: 'copy_if_missing', label: 'Fill from another field' },
  { value: 'map_value', label: 'Map known values' },
  { value: 'remove_if_invalid', label: 'Remove if invalid' },
]

const PATTERNS: FixAction['pattern'][] = ['uuid', 'iso_date', 'currency_code', 'quantity_code', 'firs_tin', 'hsn_code', 'digits']

function emptyAction(): FixAction {
  return { op: 'trim', path: '' }
}

function stateBadgeVariant(state: FixRule['state'] | undefined) {
  switch (state) {
    case 'active':
      return 'default' as const
    case 'preemptive':
      return 'secondary' as const
    case 'retired':
      return 'outline' as const
    default:
      return 'outline' as const
  }
}

// ===== Rule Editor Dialog =====

interface RuleEditorState {
  mode: 'create' | 'edit'
  rule?: FixRule
  prefillErrorText?: string
}

function RuleEditorDialog({
  state,
  onClose,
  onSaved,
}: {
  state: RuleEditorState | null
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = state?.mode === 'edit'
  const isBuiltin = isEdit && state?.rule?.kind === 'builtin'

  const [fixId, setFixId] = useState('')
  const [description, setDescription] = useState('')
  const [triggersText, setTriggersText] = useState('')
  const [extraTriggersText, setExtraTriggersText] = useState('')
  const [scopeLevel, setScopeLevel] = useState<FixScope['level']>('global')
  const [scopeKey, setScopeKey] = useState('')
  const [actions, setActions] = useState<FixAction[]>([emptyAction()])
  const [runsWithoutAutoFix, setRunsWithoutAutoFix] = useState(false)
  const [enabled, setEnabled] = useState(true)
  const [reason, setReason] = useState('')
  const [sampleErrorText, setSampleErrorText] = useState('')
  const [sampleInvoiceJson, setSampleInvoiceJson] = useState('{}')
  const [testResult, setTestResult] = useState<any>(null)
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!state) return
    if (state.mode === 'edit' && state.rule) {
      const r = state.rule
      setFixId(r.fixId)
      setDescription(r.description || '')
      setTriggersText(r.kind === 'rule' ? (r.triggers || []).join('\n') : '')
      setExtraTriggersText('')
      setScopeLevel(r.scope?.level || 'global')
      setScopeKey(r.scope && 'key' in r.scope ? r.scope.key : '')
      setActions(r.kind === 'rule' && r.actions?.length ? r.actions : [emptyAction()])
      setRunsWithoutAutoFix(!!r.runsWithoutAutoFix)
      setEnabled(r.enabled !== false)
    } else {
      setFixId('')
      setDescription('')
      setTriggersText('')
      setExtraTriggersText('')
      setScopeLevel('global')
      setScopeKey('')
      setActions([emptyAction()])
      setRunsWithoutAutoFix(false)
      setEnabled(true)
    }
    setReason('')
    setSampleErrorText(state.prefillErrorText || '')
    setSampleInvoiceJson('{}')
    setTestResult(null)
    setError(null)
  }, [state])

  if (!state) return null

  const updateAction = (idx: number, patch: Partial<FixAction>) =>
    setActions((prev) => prev.map((a, i) => (i === idx ? { ...a, ...patch } : a)))
  const removeAction = (idx: number) => setActions((prev) => prev.filter((_, i) => i !== idx))
  const addAction = () => setActions((prev) => [...prev, emptyAction()])

  const parseInvoice = (): any | null => {
    try {
      return JSON.parse(sampleInvoiceJson)
    } catch {
      return null
    }
  }

  const handleTest = async () => {
    const invoice = parseInvoice()
    if (invoice === null) {
      toast.error('Sample invoice is invalid JSON')
      return
    }
    if (!sampleErrorText.trim()) {
      toast.error('Enter the sample FIRS error text first')
      return
    }
    setTesting(true)
    setTestResult(null)
    try {
      const api = createAutoFixApi()
      const triggers = isBuiltin
        ? extraTriggersText.split('\n').map((t) => t.trim()).filter(Boolean)
        : triggersText.split('\n').map((t) => t.trim()).filter(Boolean)
      const res = await api.testRule({ triggers, actions, sample: { errorText: sampleErrorText, invoice } })
      setTestResult(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Test failed')
    } finally {
      setTesting(false)
    }
  }

  const handleSave = async () => {
    const invoice = parseInvoice()
    if (invoice === null) {
      toast.error('Sample invoice is invalid JSON')
      return
    }
    if (!reason.trim()) {
      setError('A reason is required for every create or change')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const api = createAutoFixApi()
      if (isBuiltin) {
        const extraTriggers = extraTriggersText.split('\n').map((t) => t.trim()).filter(Boolean)
        await api.patchRule(fixId, { triggers: extraTriggers, enabled, reason })
      } else if (isEdit) {
        const triggers = triggersText.split('\n').map((t) => t.trim()).filter(Boolean)
        await api.patchRule(fixId, {
          description,
          triggers,
          actions,
          scope: scopeLevel === 'global' ? { level: 'global' } : ({ level: scopeLevel, key: scopeKey } as FixScope),
          runsWithoutAutoFix,
          enabled,
          reason,
        })
      } else {
        const triggers = triggersText.split('\n').map((t) => t.trim()).filter(Boolean)
        if (!fixId.trim()) {
          setError('fixId is required')
          setSaving(false)
          return
        }
        await api.createRule({
          fixId: fixId.trim(),
          description,
          triggers,
          actions,
          scope: scopeLevel === 'global' ? { level: 'global' } : ({ level: scopeLevel, key: scopeKey } as FixScope),
          reason,
          sample: { errorText: sampleErrorText, invoice },
          runsWithoutAutoFix,
          enabled,
        })
      }
      toast.success(isEdit ? 'Fix rule updated' : 'Fix rule added')
      onSaved()
      onClose()
    } catch (err: any) {
      setError(err?.details?.problems?.[0]?.message || err?.message || 'Failed to save fix rule')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={!!state} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit Fix Rule — ${state.rule?.fixId}` : 'Add Fix Rule'}</DialogTitle>
          <DialogDescription>
            {isBuiltin
              ? 'Built-in fixes only let you add extra trigger phrases and toggle them on/off.'
              : 'A rule is saved only if it actually changes the sample invoice you give it below.'}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/5 text-sm text-destructive flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-4">
          {!isEdit && (
            <div className="space-y-1.5">
              <Label>Fix ID</Label>
              <Input
                value={fixId}
                onChange={(e) => setFixId(e.target.value)}
                placeholder="e.g. customer_tin.strip_spaces"
                className="font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">Dotted lower-case words. Permanent once created.</p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>Description</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this fix does"
              disabled={isBuiltin}
            />
          </div>

          <div className="space-y-1.5">
            <Label>{isBuiltin ? 'Extra trigger phrases (one per line)' : 'Trigger phrases (one per line)'}</Label>
            <Textarea
              value={isBuiltin ? extraTriggersText : triggersText}
              onChange={(e) => (isBuiltin ? setExtraTriggersText(e.target.value) : setTriggersText(e.target.value))}
              placeholder="customer tin"
              rows={3}
              className="font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              Phrases of 3+ characters from FIRS's error text, matched ignoring case.
              {isBuiltin && ' This built-in fix already has its own triggers — these are added on top.'}
            </p>
          </div>

          {!isBuiltin && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Scope</Label>
                  <Select value={scopeLevel} onValueChange={(v) => setScopeLevel(v as FixScope['level'])}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="global">Global</SelectItem>
                      <SelectItem value="tenant">Tenant</SelectItem>
                      <SelectItem value="erp">ERP</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {scopeLevel !== 'global' && (
                  <div className="space-y-1.5">
                    <Label>{scopeLevel === 'tenant' ? 'Tenant ID' : 'ERP name'}</Label>
                    <Input value={scopeKey} onChange={(e) => setScopeKey(e.target.value)} />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Actions</Label>
                  <Button type="button" variant="outline" size="sm" onClick={addAction}>
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add Action
                  </Button>
                </div>
                <div className="space-y-2">
                  {actions.map((action, idx) => (
                    <div key={idx} className="p-3 rounded-lg border space-y-2">
                      <div className="flex items-center gap-2">
                        <Select value={action.op} onValueChange={(v) => updateAction(idx, { op: v as FixActionOp })}>
                          <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {ACTION_OPS.map((o) => (
                              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button type="button" variant="ghost" size="icon" onClick={() => removeAction(idx)}>
                          <Trash2 className="w-4 h-4 text-muted-foreground" />
                        </Button>
                      </div>
                      <Input
                        value={action.path}
                        onChange={(e) => updateAction(idx, { path: e.target.value })}
                        placeholder="dotted path, e.g. accounting_customer_party.tin"
                        className="font-mono text-xs"
                      />
                      {action.op === 'set_case' && (
                        <Select value={action.case || 'upper'} onValueChange={(v) => updateAction(idx, { case: v as 'upper' | 'lower' })}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="upper">Upper case</SelectItem>
                            <SelectItem value="lower">Lower case</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                      {action.op === 'strip_chars' && (
                        <Input
                          value={action.chars || ''}
                          onChange={(e) => updateAction(idx, { chars: e.target.value })}
                          placeholder="characters to strip, e.g. spaces"
                          className="font-mono text-xs"
                        />
                      )}
                      {action.op === 'copy_if_missing' && (
                        <Input
                          value={(action.from || []).join(', ')}
                          onChange={(e) => updateAction(idx, { from: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                          placeholder="source paths, comma-separated"
                          className="font-mono text-xs"
                        />
                      )}
                      {action.op === 'map_value' && (
                        <Textarea
                          value={JSON.stringify(action.map || {})}
                          onChange={(e) => {
                            try {
                              updateAction(idx, { map: JSON.parse(e.target.value) })
                            } catch {
                              /* keep typing */
                            }
                          }}
                          placeholder='{"EA": "H87"}'
                          rows={2}
                          className="font-mono text-xs"
                        />
                      )}
                      {action.op === 'remove_if_invalid' && (
                        <Select value={action.pattern} onValueChange={(v) => updateAction(idx, { pattern: v as FixAction['pattern'] })}>
                          <SelectTrigger><SelectValue placeholder="Pattern" /></SelectTrigger>
                          <SelectContent>
                            {PATTERNS.map((p) => (
                              <SelectItem key={p} value={p!}>{p}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label className="text-sm">Run when auto-fix is off</Label>
              <p className="text-xs text-muted-foreground">Applies even for tenants with Auto-Fix disabled.</p>
            </div>
            <Switch checked={runsWithoutAutoFix} onCheckedChange={setRunsWithoutAutoFix} disabled={isBuiltin} />
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <Label className="text-sm">Enabled</Label>
            <Switch checked={enabled} onCheckedChange={setEnabled} />
          </div>

          <div className="space-y-2 pt-2 border-t">
            <Label className="text-sm font-medium">Sample (required to save)</Label>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">FIRS error text</Label>
              <Textarea
                value={sampleErrorText}
                onChange={(e) => setSampleErrorText(e.target.value)}
                rows={2}
                className="font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Sample invoice (JSON) that failed with it</Label>
              <Textarea
                value={sampleInvoiceJson}
                onChange={(e) => setSampleInvoiceJson(e.target.value)}
                rows={5}
                className="font-mono text-xs"
              />
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing}>
              {testing ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Wrench className="w-4 h-4 mr-2" />}
              Test
            </Button>
            {testResult && (
              <div className="p-3 rounded-lg border bg-muted/30 space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge variant={testResult.triggered ? 'default' : 'outline'}>
                    {testResult.triggered ? 'Triggered' : 'Not triggered'}
                  </Badge>
                  <Badge variant={testResult.changed ? 'default' : 'outline'}>
                    {testResult.changed ? 'Changed invoice' : 'No change'}
                  </Badge>
                </div>
                {testResult.changes?.length > 0 && (
                  <div className="rounded border overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-muted/50">
                          <th className="p-2 text-left font-medium">Path</th>
                          <th className="p-2 text-left font-medium">Before</th>
                          <th className="p-2 text-left font-medium">After</th>
                        </tr>
                      </thead>
                      <tbody>
                        {testResult.changes.map((c: any, i: number) => (
                          <tr key={i} className="border-t">
                            <td className="p-2 font-mono">{c.path}</td>
                            <td className="p-2 font-mono text-muted-foreground">{JSON.stringify(c.before)}</td>
                            <td className="p-2 font-mono">{JSON.stringify(c.after)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5 pt-2 border-t">
            <Label>Reason (required)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why this rule/change" />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            {isEdit ? 'Save Changes' : 'Add Rule'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ===== Errors Tab =====

function ErrorsTab({ onCreateRuleFromError }: { onCreateRuleFromError: (errorText: string) => void }) {
  const [errors, setErrors] = useState<AutoFixError[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<'unfixed' | 'fixed' | 'all'>('unfixed')
  const [selected, setSelected] = useState<AutoFixError | null>(null)

  const fetchErrors = useCallback(async () => {
    setLoading(true)
    try {
      const api = createAutoFixApi()
      const res = await api.getErrors({ status, limit: 100 })
      setErrors(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load FIRS errors')
    } finally {
      setLoading(false)
    }
  }, [status])

  useEffect(() => {
    fetchErrors()
  }, [fetchErrors])

  const columns: Column<AutoFixError & { id: string }>[] = useMemo(
    () => [
      { key: 'normalizedText', header: 'Error', accessor: (e) => <span className="font-mono text-xs">{e.normalizedText}</span> },
      { key: 'occurrences', header: 'Occurrences', accessor: (e) => e.occurrences },
      { key: 'tenantCount', header: 'Tenants', accessor: (e) => e.tenantCount ?? '—' },
      { key: 'lastSeenAt', header: 'Last Seen', accessor: (e) => new Date(e.lastSeenAt).toLocaleString() },
      {
        key: 'fixed',
        header: 'Status',
        accessor: (e) => (
          <div className="flex items-center gap-1.5">
            <Badge variant={e.fixed ? 'default' : 'outline'}>{e.fixed ? 'Fixed' : 'Unfixed'}</Badge>
            {e.spikeAlertedAt && (
              <Badge variant="destructive" className="text-[10px]">Spike alerted</Badge>
            )}
          </div>
        ),
      },
    ],
    [],
  )

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Label className="text-sm text-muted-foreground">Status</Label>
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="unfixed">Unfixed</SelectItem>
            <SelectItem value="fixed">Fixed</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DataTable
        data={errors.map((e) => ({ ...e, id: e.fingerprint }))}
        columns={columns}
        isLoading={loading}
        onRowClick={(e) => setSelected(e)}
        emptyMessage="No FIRS errors recorded"
      />

      <Dialog open={!!selected} onOpenChange={(next) => !next && setSelected(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          {selected && (
            <>
              <DialogHeader>
                <DialogTitle>FIRS Error</DialogTitle>
                <DialogDescription>
                  Seen {selected.occurrences} time{selected.occurrences === 1 ? '' : 's'}
                  {selected.tenantCount ? `, across ${selected.tenantCount} tenant${selected.tenantCount === 1 ? '' : 's'}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="p-3 rounded-lg border bg-muted/30 font-mono text-xs whitespace-pre-wrap break-words">
                  {selected.sampleRawText}
                </div>
                {selected.fixes.length > 0 && (
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Fixes tried</Label>
                    <div className="space-y-1.5">
                      {selected.fixes.map((f) => (
                        <div key={f.fixId} className="flex items-center justify-between text-xs p-2 rounded border">
                          <span className="font-mono">{f.fixId}</span>
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">
                              {f.successes}/{f.attempts}
                            </span>
                            <Badge variant={stateBadgeVariant(f.state)} className="text-[10px]">{f.state}</Badge>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button
                  onClick={() => {
                    onCreateRuleFromError(selected.sampleRawText)
                    setSelected(null)
                  }}
                >
                  <Wrench className="w-4 h-4 mr-2" />
                  Create Fix Rule
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ===== Rules Tab =====

function RulesTab({ onEdit }: { onEdit: (rule: FixRule) => void }) {
  const [rules, setRules] = useState<FixRule[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRules = useCallback(async () => {
    setLoading(true)
    try {
      const api = createAutoFixApi()
      const res = await api.getRules()
      setRules(res.data)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load fix rules')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchRules()
  }, [fetchRules])

  const handleToggle = async (rule: FixRule, enabled: boolean) => {
    setRules((prev) => prev.map((r) => (r.fixId === rule.fixId ? { ...r, enabled } : r)))
    try {
      const api = createAutoFixApi()
      await api.patchRule(rule.fixId, { enabled, reason: enabled ? 'Re-enabled from Fix Rules page' : 'Disabled from Fix Rules page' })
      toast.success(`${rule.fixId} ${enabled ? 'enabled' : 'disabled'}`)
    } catch (err: any) {
      setRules((prev) => prev.map((r) => (r.fixId === rule.fixId ? { ...r, enabled: !enabled } : r)))
      toast.error(err?.message || 'Failed to update rule')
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
    <div className="space-y-3">
      {rules.map((rule) => (
        <Card key={rule.fixId}>
          <CardContent className="pt-4 pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-medium">{rule.fixId}</span>
                  <Badge variant={rule.kind === 'builtin' ? 'outline' : 'secondary'} className="text-[10px]">
                    {rule.kind === 'builtin' ? 'Built-in' : 'Custom rule'}
                  </Badge>
                  <Badge variant={stateBadgeVariant(rule.state)} className="text-[10px]">{rule.state}</Badge>
                  {!rule.enabled && <Badge variant="outline" className="text-[10px]">Off</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">{rule.description}</p>
                <p className="text-xs text-muted-foreground">
                  {rule.successes}/{rule.attempts} successful
                  {rule.scope && rule.scope.level !== 'global' && ` · scoped to ${rule.scope.level}:${rule.scope.key}`}
                </p>
                {rule.problems && rule.problems.length > 0 && (
                  <p className="text-xs text-destructive">{rule.problems.join('; ')}</p>
                )}
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Switch checked={rule.enabled !== false} onCheckedChange={(v) => handleToggle(rule, v)} />
                <Button variant="outline" size="sm" onClick={() => onEdit(rule)}>Edit</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

// ===== Page =====

export default function AdminAutoFix() {
  const [editorState, setEditorState] = useState<RuleEditorState | null>(null)
  const [rulesKey, setRulesKey] = useState(0)

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Auto-Fix</h1>
          <p className="text-sm text-muted-foreground">
            FIRS errors invoices finally failed with, and the fixes that clear them.
          </p>
        </div>
        <Button onClick={() => setEditorState({ mode: 'create' })}>
          <Plus className="w-4 h-4 mr-2" />
          Add Fix Rule
        </Button>
      </div>

      <Tabs defaultValue="errors">
        <TabsList>
          <TabsTrigger value="errors">FIRS Errors</TabsTrigger>
          <TabsTrigger value="rules">Fix Rules</TabsTrigger>
        </TabsList>
        <TabsContent value="errors" className="mt-4">
          <ErrorsTab onCreateRuleFromError={(errorText) => setEditorState({ mode: 'create', prefillErrorText: errorText })} />
        </TabsContent>
        <TabsContent value="rules" className="mt-4" key={rulesKey}>
          <RulesTab onEdit={(rule) => setEditorState({ mode: 'edit', rule })} />
        </TabsContent>
      </Tabs>

      <RuleEditorDialog
        state={editorState}
        onClose={() => setEditorState(null)}
        onSaved={() => setRulesKey((k) => k + 1)}
      />
    </div>
  )
}
