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
    (req, res) => {
      const badgeCode = String(req.body?.badgeCode || '').trim().toUpperCase();
      const roomId = String(req.body?.roomId || '').trim();

      if (!badgeCode || !roomId) {
        return res.status(400).json({ error: 'badgeCode en roomId zijn verplicht.' });
      }

      const room = db.state.serverRooms.find((r) => r.id === roomId) || null;
      const enrichedRoom = room ? db.enrichRoom(room) : null;
      const badge = db.state.badges.find((b) => b.badgeCode.toUpperCase() === badgeCode) || null;
      const owner = badge ? db.state.users.find((u) => u.id === badge.userId) || null : null;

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
            db.state.badgeRoomAccess.some(
              (a) => a.badgeId === badge.id && a.roomId === room.id
            );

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
        badgeOwnerName: owner ? `${owner.firstName} ${owner.lastName}`.trim() : 'Onbekend',
        roomId,
        roomName: enrichedRoom ? enrichedRoom.name : 'Onbekende ruimte',
        hallName: enrichedRoom ? enrichedRoom.hallName : '-',
        datacenterName: enrichedRoom ? enrichedRoom.datacenterCode : '-',
        companyId: enrichedRoom ? enrichedRoom.companyId : badge ? badge.companyId : null,
        granted,
        reason,
        scannedAt: timestamp
      };

      db.state.accessLogs.unshift(logEntry);
      // Keep log history bounded in JSON file
      if (db.state.accessLogs.length > 250) {
        db.state.accessLogs.length = 250;
      }
      db.save();

      broadcastChange('scans', 'verified', {
        companyId: logEntry.companyId,
        userId: owner ? owner.id : null,
        granted
      });

      return res.status(200).json({
        granted,
        reason,
        badgeOwner: owner ? db.enrichBadgeOwner(owner) : null,
        room: enrichedRoom,
        timestamp
      });
    }
  );

  // GET /api/scanner/rooms/:roomId/authorized-badges -> Feed of active authorized badges for a door scanner
  router.get(
    '/rooms/:roomId/authorized-badges',
    authenticateScannerOrRoles('superadmin', 'noc_admin', 'security'),
    (req, res) => {
      const room = db.state.serverRooms.find((r) => r.id === req.params.roomId);
      if (!room) {
        return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
      }

      const authorizedBadgeIds = new Set(
        db.state.badgeRoomAccess
          .filter((a) => a.roomId === room.id)
          .map((a) => a.badgeId)
      );

      const badges = db.state.badges
        .filter((b) => {
          if (!authorizedBadgeIds.has(b.id)) return false;
          if (b.companyId !== room.companyId) return false;
          return computeEffectiveBadgeStatus(b) === 'active';
        })
        .map((b) => {
          const owner = db.state.users.find((u) => u.id === b.userId);
          return {
            badgeId: b.id,
            badgeCode: b.badgeCode,
            badgeType: b.badgeType,
            validFrom: b.validFrom,
            validUntil: b.validUntil,
            ownerId: owner ? owner.id : null,
            ownerName: owner ? `${owner.firstName} ${owner.lastName}`.trim() : 'Onbekend',
            ownerEmail: owner ? owner.email : null
          };
        });

      return res.status(200).json({
        room: db.enrichRoom(room),
        authorizedCount: badges.length,
        badges
      });
    }
  );

  // GET /api/scanner/logs -> Live scan audit log filtered by role/tenant
  router.get('/logs', authenticate, (req, res) => {
    let logs = [...db.state.accessLogs];

    if (req.user.role === 'client') {
      logs = logs.filter((l) => l.companyId === req.user.companyId);
    } else if (req.user.role === 'badgeowner') {
      const ownBadge = db.state.badges.find((b) => b.userId === req.user.id);
      logs = ownBadge ? logs.filter((l) => l.badgeId === ownBadge.id) : [];
    }

    // Sort newest first
    logs.sort((a, b) => new Date(b.scannedAt).getTime() - new Date(a.scannedAt).getTime());

    const limit = Number(req.query.limit);
    if (Number.isFinite(limit) && limit > 0) {
      logs = logs.slice(0, limit);
    }

    return res.status(200).json(logs);
  });

  return router;
}
