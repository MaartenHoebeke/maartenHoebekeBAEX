/**
 * Computes the effective runtime status of a badge taking both manual status
 * ('active' | 'suspended' | 'revoked') and validity window into account.
 * Physical entry point scanners and UI status pills rely on this single source of truth.
 */
export function computeEffectiveBadgeStatus(badge, now = new Date()) {
  if (!badge) return 'revoked';
  if (badge.status === 'revoked') return 'revoked';
  if (badge.status === 'suspended') return 'suspended';

  if (badge.validFrom) {
    const from = new Date(badge.validFrom);
    if (!Number.isNaN(from.getTime()) && now < from) {
      return 'not_yet_valid';
    }
  }

  if (badge.badgeType === 'temporary' && badge.validUntil) {
    const until = new Date(badge.validUntil);
    if (!Number.isNaN(until.getTime()) && now > until) {
      return 'expired';
    }
  }

  return 'active';
}
