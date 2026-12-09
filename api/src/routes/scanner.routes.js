import { Router } from 'express';
import crypto from 'node:crypto';
import { computeEffectiveBadgeStatus } from '../db/seed.js';

export function createScannerRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, authenticateScannerOrRoles } = authMiddleware;

  // POST /api/scanner/verify -> Entry point scanner verifies badgeCode + roomId
  router.post(
    '/verify',
    authenticateScannerOrRoles('superadmin', 'noc_admin', 'security'),
    async (req, res) => {
      const badgeCode = String(req.body?.badgeCode || '').trim().toUpperCase();
      const roomId = String(req.body?.roomId || '').trim();

      if (!badgeCode || !roomId) {
        return res.status(400).json({ error: 'badgeCode en roomId zijn verplicht.' });
      }

      const room = await db.findRoomById(roomId);
      const badge = await db.findBadgeByCode(badgeCode);
      const owner = badge ? await db.findBadgeOwnerById(badge.userId) : null;

      let granted = false;
      let reason = 'GRANTED';

      if (!room) {
        reason = 'ROOM_NOT_FOUND';
      } else if (!badge || !owner) {
        reason = 'BADGE_NOT_FOUND';
      } else {
        const effectiveStatus = computeEffectiveBadgeStatus(badge);
        if (effectiveStatus === 'suspended') {
          reason = 'BADGE_SUSPENDED';
        } else if (effectiveStatus === 'revoked') {
          reason = 'BADGE_REVOKED';
        } else if (effectiveStatus === 'not_yet_valid') {
          reason = 'BADGE_NOT_YET_VALID';
        } else if (effectiveStatus === 'expired') {
          reason = 'BADGE_EXPIRED';
        } else {
          const hasExplicitAccess =
            room.companyId === badge.companyId &&
            (await db.hasBadgeRoomAccess(badge.id, room.id));

          if (!hasExplicitAccess) {
            reason = 'NO_ROOM_ACCESS';
          } else {
            granted = true;
            reason = 'GRANTED';
          }
        }
      }

      const timestamp = new Date().toISOString();
      const logEntry = {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        badgeCode,
        badgeId: badge ? badge.id : null,
        badgeOwnerName: owner ? owner.fullName : 'Onbekend',
        roomId,
        roomName: room ? room.name : 'Onbekende ruimte',
        hallName: room ? room.hallName : '-',
        datacenterName: room ? room.datacenterCode : '-',
        companyId: room ? room.companyId : badge ? badge.companyId : null,
        granted,
        reason,
        scannedAt: timestamp
      };

      await db.insertAccessLog(logEntry);

      broadcastChange('scans', 'verified', {
        companyId: logEntry.companyId,
        userId: owner ? owner.id : null,
        granted
      });

      return res.status(200).json({
        granted,
        reason,
        badgeOwner: owner,
        room,
        timestamp
      });
    }
  );

  // GET /api/scanner/rooms/:roomId/authorized-badges -> Feed of active authorized badges for a door scanner
  router.get(
    '/rooms/:roomId/authorized-badges',
    authenticateScannerOrRoles('superadmin', 'noc_admin', 'security'),
    async (req, res) => {
      const room = await db.findRoomById(req.params.roomId);
      if (!room) {
        return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
      }

      const badges = await db.listAuthorizedBadgesForRoom(room);

      return res.status(200).json({
        room,
        authorizedCount: badges.length,
        badges
      });
    }
  );

  // GET /api/scanner/logs -> Live scan audit log filtered by role/tenant
  router.get('/logs', authenticate, async (req, res) => {
    let companyId = null;
    let badgeId = null;

    if (req.user.role === 'client') {
      companyId = req.user.companyId;
    } else if (req.user.role === 'badgeowner') {
      const own = await db.findBadgeOwnerById(req.user.id);
      if (!own?.badge) {
        return res.status(200).json([]);
      }
      badgeId = own.badge.id;
    }

    const limit = Number(req.query.limit);
    const logs = await db.listAccessLogs({
      companyId,
      badgeId,
      limit: Number.isFinite(limit) && limit > 0 ? limit : null
    });

    return res.status(200).json(logs);
  });

  return router;
}
