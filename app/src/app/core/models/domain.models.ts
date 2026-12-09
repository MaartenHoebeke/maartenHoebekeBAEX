export type UserRole = 'superadmin' | 'noc_admin' | 'security' | 'client' | 'badgeowner';
export type BadgeType = 'permanent' | 'temporary';
export type BadgeStatus = 'active' | 'suspended' | 'revoked';
export type EffectiveBadgeStatus = 'active' | 'suspended' | 'revoked' | 'expired' | 'not_yet_valid';
export type SecurityLevel = 'standard' | 'high' | 'critical';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone: string;
  companyId: string | null;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Company {
  id: string;
  name: string;
  vatNumber: string;
  contactEmail: string;
  createdAt: string;
  roomCount?: number;
  clientCount?: number;
  badgeOwnerCount?: number;
}

export interface Datacenter {
  id: string;
  code: string;
  name: string;
  location: string;
  createdAt: string;
  halls?: Hall[];
}

export interface Hall {
  id: string;
  datacenterId: string;
  name: string;
  floor: string;
  createdAt: string;
  rooms?: ServerRoom[];
}

export interface ServerRoom {
  id: string;
  hallId: string;
  companyId: string;
  name: string;
  rackCount: number;
  securityLevel: SecurityLevel;
  createdAt: string;
  hallName?: string | null;
  floor?: string | null;
  datacenterId?: string | null;
  datacenterCode?: string | null;
  datacenterName?: string | null;
  companyName?: string | null;
}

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

export interface BadgeOwner {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  phone: string;
  role: 'badgeowner';
  companyId: string;
  companyName: string | null;
  createdAt: string;
  updatedAt: string;
  badge: Badge | null;
  roomIds: string[];
  rooms: ServerRoom[];
}

export interface AccessLog {
  id: string;
  badgeCode: string;
  badgeId: string | null;
  badgeOwnerName: string;
  roomId: string;
  roomName: string;
  hallName: string;
  datacenterName: string;
  companyId: string | null;
  granted: boolean;
  reason: string;
  scannedAt: string;
}

export interface ScannerVerifyResult {
  granted: boolean;
  reason: string;
  badgeOwner: BadgeOwner | null;
  room: ServerRoom | null;
  timestamp: string;
}

export interface AuthorizedBadgesResponse {
  room: ServerRoom;
  authorizedCount: number;
  badges: Array<{
    badgeId: string;
    badgeCode: string;
    badgeType: BadgeType;
    validFrom: string;
    validUntil: string | null;
    ownerId: string | null;
    ownerName: string;
    ownerEmail: string | null;
  }>;
}

export interface RealtimeEvent {
  topic: 'system' | 'badgeowners' | 'clients' | 'companies' | 'infrastructure' | 'users' | 'scans';
  action: string;
  meta: Record<string, unknown>;
  timestamp: string;
}
