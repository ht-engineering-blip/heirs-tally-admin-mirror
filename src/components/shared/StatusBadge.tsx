import { cn } from '@/lib/utils';

interface StatusBadgeProps {
  status: string;
  variant?: 'default' | 'outline';
  labelCase?: 'capitalize' | 'uppercase' | 'lowercase';
}

const statusConfig: Record<string, { label: string; className: string }> = {
  active: { label: 'Active', className: 'status-active' },
  onboarding: { label: 'Onboarding', className: 'status-onboarding' },
  pending: { label: 'Pending', className: 'status-pending' },
  pending_approval: { label: 'Pending Approval', className: 'status-pending' },
  deleted: { label: 'Deleted', className: 'status-inactive' },
  suspended: { label: 'Suspended', className: 'status-error' },
  inactive: { label: 'Inactive', className: 'status-inactive' },
  submitted: { label: 'Submitted', className: 'status-active' },
  validated: { label: 'Validated', className: 'bg-info/10 text-info' },
  invited: { label: 'Invited', className: 'bg-info/10 text-info' },
  failed: { label: 'Failed', className: 'status-error' },
  transmission_failed: { label: 'Transmission Failed', className: 'status-error' },
  cancelled: { label: 'Cancelled', className: 'status-inactive' },
  locked: { label: 'Locked', className: 'status-error' },
  revoked: { label: 'Revoked', className: 'status-error' },
  expired: { label: 'Expired', className: 'status-inactive' },
  // Inbound invoice lifecycle statuses (status prop arrives lowercased with
  // underscores replaced by spaces, e.g. "synced_to_erp" -> "synced to erp").
  // Deliberately excludes "transmitted": its label differs by invoice
  // direction ("Received" inbound vs "Transmitted" outbound) and this
  // component doesn't know which, so callers must resolve that label
  // themselves before passing a status in — see transactions/page.tsx.
  acknowledged: { label: 'Acknowledged', className: 'bg-info/10 text-info' },
  downloaded: { label: 'Downloaded', className: 'bg-success/10 text-success' },
  'synced to erp': { label: 'In ERP', className: 'bg-success/10 text-success' },
  paid: { label: 'Paid', className: 'bg-success/10 text-success' },
  rejected: { label: 'Rejected', className: 'status-error' },
  canceled: { label: 'Canceled', className: 'status-inactive' },
  partial: { label: 'Partial', className: 'bg-warning/10 text-warning' },
  overdue: { label: 'Overdue', className: 'status-error' },
};

export function StatusBadge({ status, variant = 'default', labelCase="lowercase" }: StatusBadgeProps) {
  const config = statusConfig[status] || { label: status, className: 'status-inactive' };

  let displayedLabel = config.label;
  if (labelCase === 'uppercase') {
    displayedLabel = displayedLabel.toUpperCase();
  } else if (labelCase === 'lowercase') {
    displayedLabel = displayedLabel.toLowerCase();
  }

  return (
    <span className={cn('status-badge', config.className)}>
      {displayedLabel}
    </span>
  );
}
