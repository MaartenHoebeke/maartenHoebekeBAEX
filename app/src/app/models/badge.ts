export type BadgeType = 'permanent' | 'temporary';
export type BadgeStatus = 'active' | 'suspended' | 'revoked';
export type EffectiveBadgeStatus = 'active' | 'suspended' | 'revoked' | 'expired' | 'not_yet_valid';

export interface Badge {
  id: string;
  userId: string;
  companyId: string;
  badgeCode: string;
  badgeType: BadgeType;
  status: BadgeStatus;
  effectiveStatus: EffectiveBadgeStatus;
  validFrom: string;
  validUntil: string | null;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
