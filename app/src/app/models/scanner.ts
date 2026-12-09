import { BadgeType } from './badge';
import { BadgeOwner } from './badge-owner';
import { ServerRoom } from './server-room';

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
