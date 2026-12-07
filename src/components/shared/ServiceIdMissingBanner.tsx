'use client';

import Link from 'next/link';
import { AlertCircle } from 'lucide-react';

/**
 * Shown on an outbound invoice's detail view when its transform step failed
 * with lastJobError.errorCode === "TENANT_SERVICE_ID_MISSING" (PR #346) — the
 * tenant has no FIRS service ID configured, so the invoice can't get an IRN.
 */
export function ServiceIdMissingBanner({
  hints,
  tenantServiceIdHref,
}: {
  hints?: string[];
  /** Admin view only — a tenant can't fix this themselves, so this is omitted on the tenant dashboard. */
  tenantServiceIdHref?: string;
}) {
  return (
    <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg space-y-2">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-destructive shrink-0" />
        <p className="text-sm font-medium text-destructive">This business has no FIRS service ID</p>
      </div>
      <p className="text-sm text-foreground">
        The invoice can't be transformed into an IRN without one.
      </p>
      {hints && hints.length > 0 && (
        <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
          {hints.map((hint, idx) => (
            <li key={idx}>{hint}</li>
          ))}
        </ul>
      )}
      {tenantServiceIdHref && (
        <Link href={tenantServiceIdHref} className="text-xs font-medium text-primary hover:underline inline-block">
          Set the tenant's FIRS service ID →
        </Link>
      )}
    </div>
  );
}
