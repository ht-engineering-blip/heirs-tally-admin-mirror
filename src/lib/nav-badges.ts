/**
 * "New" nav badges that expire on their own. Set `addedOn` to the date the
 * feature shipped (YYYY-MM-DD) — the badge shows for `weeks` weeks from
 * that date, then stops rendering automatically. No follow-up cleanup PR
 * needed when the window passes.
 */
export function isNewFeature(addedOn: string, weeks = 6): boolean {
  const addedAt = new Date(addedOn).getTime()
  const expiresAt = addedAt + weeks * 7 * 24 * 60 * 60 * 1000
  return Date.now() < expiresAt
}

export const NEW_BADGE_LABEL = 'New'

// Shipped together on 2026-12-01 — update the date here if any of these
// ships later than the others, rather than letting its badge expire early
// or linger past 6 weeks from when it actually went out.
export const MONITORING_ADDED_ON = '2026-12-01'
export const PLATFORM_ADMINS_ADDED_ON = '2026-12-01'
export const ALERT_RECIPIENTS_ADDED_ON = '2026-12-01'

// Shipped together on 2026-12-14 (XML support, self-learning auto-fix, NRS
// monitoring) — same reasoning as the 2026-12-01 batch above.
export const AUTO_FIX_ADDED_ON = '2026-12-14'
export const NRS_TESTS_ADDED_ON = '2026-12-14'
export const FLOW_TESTS_ADDED_ON = '2026-12-14'
