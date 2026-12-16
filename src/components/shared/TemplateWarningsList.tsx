import { AlertTriangle, Info } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { InvoiceWarning } from '@/types/monitoring';

/**
 * Template defaults that filled a field the ERP sent nothing for (e.g.
 * today's date for issue_date). These never reached FIRS as the ERP's own
 * data, so a `fix_required` one means the tenant should start sending that
 * field for real — surfaced here, not hidden, even though the invoice went
 * through fine.
 */
export function TemplateWarningsList({ warnings, className }: { warnings: InvoiceWarning[]; className?: string }) {
  if (!warnings || warnings.length === 0) return null;

  const sorted = [...warnings].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === 'fix_required' ? -1 : 1,
  );

  return (
    <div className={cn('space-y-1.5', className)}>
      <p className="text-xs font-medium text-muted-foreground">
        Template defaults used ({warnings.length})
      </p>
      <div className="space-y-1.5">
        {sorted.map((w, idx) => {
          const isFixRequired = w.severity === 'fix_required';
          return (
            <div
              key={idx}
              className={cn(
                'flex items-start gap-2 p-2 rounded-lg border text-xs',
                isFixRequired ? 'border-amber-500/30 bg-amber-500/10' : 'border-border bg-muted/30',
              )}
            >
              {isFixRequired ? (
                <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              ) : (
                <Info className="w-3.5 h-3.5 mt-0.5 shrink-0 text-muted-foreground" />
              )}
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <code className="font-mono">{w.field}</code>
                  <Badge variant={isFixRequired ? 'destructive' : 'outline'} className="text-[10px]">
                    {isFixRequired ? 'Needs fix in ERP' : 'Info'}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{w.message}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
