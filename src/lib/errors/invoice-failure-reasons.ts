import type { ValidationIssue } from '@/types/mapping';

// The backend now stops an invoice before FIRS with one message per field,
// each shaped "field.path: what is wrong; what to send", joined with "; "
// when more than one field failed — e.g. "issue_date: the ERP sent no issue
// date; send the invoice's issue date from the ERP; invoice_line[0]
// .hsn_code: the ERP sent no HS code; send the item's HS code...". A plain
// split on "; " would cut each field's own two clauses apart, so a chunk is
// only treated as the start of a new field when it actually looks like
// "identifier-ish-path: ...": other chunks (the "send ..." half of the
// previous field's reason) are folded back onto the field before them.
const FIELD_HEADER = /^([a-zA-Z_][\w.[\]]*):\s*([\s\S]*)$/;

const WRAPPER_PREFIXES = [/^Invoice not sent to FIRS:\s*/i, /^Failed to generate IRN:\s*/i];

/**
 * Splits a combined pre-FIRS failure message into one row per field. Returns
 * a single field-less row when the message doesn't match this shape at all
 * (e.g. a FIRS rejection or a generic error), so callers can render it the
 * same way either way.
 */
export function parseInvoiceFailureReasons(raw: string | undefined | null): ValidationIssue[] {
  if (!raw) return [];
  const trimmed = raw.trim();

  // Only attempt this on the backend's own pre-FIRS field-list wrapper —
  // anything else (an NRS rejection, an ERP sync failure) can coincidentally
  // contain "word:" near the start and would be mis-split otherwise.
  const matchedPrefix = WRAPPER_PREFIXES.find((prefix) => prefix.test(trimmed));
  if (!matchedPrefix) return [];
  const text = trimmed.replace(matchedPrefix, '');

  const chunks = text.split('; ').map((c) => c.trim()).filter(Boolean);
  const reasons: ValidationIssue[] = [];
  for (const chunk of chunks) {
    const match = chunk.match(FIELD_HEADER);
    if (match) {
      reasons.push({ field: match[1], message: match[2] });
    } else if (reasons.length > 0) {
      reasons[reasons.length - 1].message += `; ${chunk}`;
    } else {
      reasons.push({ message: chunk });
    }
  }
  return reasons;
}

/** True once parseInvoiceFailureReasons found the field-list wrapper at all — the cue to show a table instead of one plain sentence. */
export function isFieldLevelFailure(reasons: ValidationIssue[]): boolean {
  return reasons.length > 0;
}
