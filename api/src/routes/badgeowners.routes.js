import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { normalizeText, validatePersonFields } from '../utils/validation.js';

const VALID_BADGE_TYPES = ['permanent', 'temporary'];
const VALID_BADGE_STATUSES = ['active', 'suspended', 'revoked'];

async function validateRoomIdsForCompany(db, roomIds, companyId) {
  if (!Array.isArray(roomIds)) {
    return { error: 'roomIds moet een lijst van serverruimte-IDs zijn.' };
  }
  const uniqueIds = [...new Set(roomIds.map((id) => String(id).trim()).filter(Boolean))];
  for (const roomId of uniqueIds) {
    const room = await db.findRoomById(roomId);
    if (!room) {
      return { error: `Serverruimte ${roomId} bestaat niet.` };
    }
    // Business rule: badgeowners may only be granted access to rooms of their own employer.
    if (room.companyId !== companyId) {
      return {
        error: `Serverruimte "${room.name}" behoort niet toe aan het bedrijf van deze badgeowner.`
      };
    }
  }
  return { roomIds: uniqueIds };
}

function validateBadgeSchedule(badgeType, validFromInput, validUntilInput) {
  if (!VALID_BADGE_TYPES.includes(badgeType)) {
    return { error: 'badgeType moet "permanent" of "temporary" zijn.' };
  }

  const validFromDate = validFromInput ? new Date(validFromInput) : new Date();
  if (Number.isNaN(validFromDate.getTime())) {
    return { error: 'Ongeldige startdatum (validFrom).' };
  }

  if (badgeType === 'temporary') {
    if (!validUntilInput) {
      return { error: 'Een tijdelijke badge vereist een einddatum (validUntil).' };
    }
    const validUntilDate = new Date(validUntilInput);
    if (Number.isNaN(validUntilDate.getTime())) {
      return { error: 'Ongeldige einddatum (validUntil).' };
    }
    if (validUntilDate <= validFromDate) {
      return { error: 'Einddatum (validUntil) moet na de startdatum (validFrom) liggen.' };
    }
    return {
      validFrom: validFromDate.toISOString(),
      validUntil: validUntilDate.toISOString()
    };
  }

  return {
    validFrom: validFromDate.toISOString(),
    validUntil: null
  };
}

export function createBadgeOwnersRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/badgeowners -> Superadmin, NOC Admin, Security (all) or Client (own company only)
  router.get(
    '/',
    authenticate,
    requireRoles('superadmin', 'noc_admin', 'security', 'client'),
    async (req, res) => {
      const companyId =
        req.user.role === 'client'
          ? req.user.companyId
          : req.query.companyId
            ? String(req.query.companyId)
            : null;

      const list = await db.listBadgeOwners({
        companyId,
        status: req.query.status ? String(req.query.status) : null,
        badgeType: req.query.badgeType ? String(req.query.badgeType) : null,
        search: req.query.search ? String(req.query.search) : null
      });

      return res.status(200).json(list);
    }
  );

  // GET /api/badgeowners/:id -> Detailed view with tenant/ownership enforcement
  router.get('/:id', authenticate, async (req, res) => {
    const owner = await db.findBadgeOwnerById(req.params.id);
    if (!owner) {
      return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
    }

    if (req.user.role === 'client' && owner.companyId !== req.user.companyId) {
      return res.status(403).json({ error: 'Geen toegang tot badgeowners van een andere company.' });
    }
    if (req.user.role === 'badgeowner' && owner.id !== req.user.id) {
      return res.status(403).json({ error: 'Je kan alleen je eigen badgegegevens raadplegen.' });
    }

    return res.status(200).json(owner);
  });

  // POST /api/badgeowners -> Superadmin, NOC Admin, and Client (creates permanent or temporary badgeowners)
  router.post('/', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), async (req, res) => {
    const personCheck = validatePersonFields(req.body, {}, { passwordRequired: true });
    if (personCheck.error) {
      return res.status(400).json({ error: personCheck.error });
    }
    const { email, password, firstName, lastName, phone } = personCheck.data;

    const badgeType = normalizeText(req.body?.badgeType || 'permanent');
    const status = normalizeText(req.body?.status || 'active');
    const notes = normalizeText(req.body?.notes);
    const requestedCode = req.body?.badgeCode ? normalizeText(req.body.badgeCode).toUpperCase() : '';
    const roomIdsInput = req.body?.roomIds ?? [];

    let companyId = req.body?.companyId ? normalizeText(req.body.companyId) : '';
    if (req.user.role === 'client') {
      if (companyId && companyId !== req.user.companyId) {
        return res.status(403).json({
          error: 'Een client kan enkel badgeowners aanmaken voor zijn eigen company.'
        });
      }
      companyId = req.user.companyId;
    }

    if (!companyId || !(await db.findCompanyById(companyId))) {
      return res.status(400).json({ error: 'Geldige company is verplicht.' });
    }

    if (await db.isEmailTaken(email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }

    if (!VALID_BADGE_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Ongeldige badgestatus.' });
    }

    const scheduleCheck = validateBadgeSchedule(
      badgeType,
      req.body?.validFrom,
      req.body?.validUntil
    );
    if (scheduleCheck.error) {
      return res.status(400).json({ error: scheduleCheck.error });
    }

    const roomCheck = await validateRoomIdsForCompany(db, roomIdsInput, companyId);
    if (roomCheck.error) {
      return res.status(400).json({ error: roomCheck.error });
    }

    const badgeCode = requestedCode || (await db.generateNextBadgeCode());
    if (await db.findBadgeByCode(badgeCode)) {
      return res.status(409).json({ error: 'Deze badgeCode is al in gebruik.' });
    }

    const now = new Date().toISOString();
    const userId = `usr-${crypto.randomUUID().slice(0, 8)}`;
    const badgeId = `bdg-${crypto.randomUUID().slice(0, 8)}`;

    const created = await db.createBadgeOwner({
      user: {
        id: userId,
        email,
        passwordHash: bcrypt.hashSync(password, 10),
        firstName,
        lastName,
        phone,
        companyId,
        createdAt: now,
        updatedAt: now
      },
      badge: {
        id: badgeId,
        companyId,
        badgeCode,
        badgeType,
        status,
        validFrom: scheduleCheck.validFrom,
        validUntil: scheduleCheck.validUntil,
        notes,
        createdBy: req.user.id,
        createdAt: now,
        updatedAt: now
      },
      roomIds: roomCheck.roomIds,
      grantedBy: req.user.id
    });

    broadcastChange('badgeowners', 'created', { userId: created.id, companyId });
    return res.status(201).json(created);
  });

  // PUT /api/badgeowners/:id -> Update badgeowner details, badge validity, and granular room access
  router.put('/:id', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), async (req, res) => {
    const existing = await db.findBadgeOwnerById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
    }

    if (req.user.role === 'client' && existing.companyId !== req.user.companyId) {
      return res.status(403).json({ error: 'Geen rechten om badgeowners van een andere company te wijzigen.' });
    }

    const badge = existing.badge;
    if (!badge) {
      return res.status(404).json({ error: 'Badge record ontbreekt voor deze gebruiker.' });
    }

    let companyId = existing.companyId;
    if (req.body?.companyId !== undefined && req.body.companyId !== existing.companyId) {
      if (req.user.role === 'client') {
        return res.status(403).json({ error: 'Een client kan een badgeowner niet naar een andere company verplaatsen.' });
      }
      const requestedCompany = String(req.body.companyId).trim();
      if (!(await db.findCompanyById(requestedCompany))) {
        return res.status(400).json({ error: 'Geldige company is verplicht.' });
      }
      companyId = requestedCompany;
    }

    const personCheck = validatePersonFields(req.body, existing, { passwordRequired: false });
    if (personCheck.error) {
      return res.status(400).json({ error: personCheck.error });
    }
    const { email, firstName, lastName, phone, password: newPassword } = personCheck.data;

    if (await db.isEmailTaken(email, existing.id)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }

    const badgeType =
      req.body?.badgeType !== undefined ? normalizeText(req.body.badgeType) : badge.badgeType;
    const status =
      req.body?.status !== undefined ? normalizeText(req.body.status) : badge.status;
    const notes =
      req.body?.notes !== undefined ? normalizeText(req.body.notes) : badge.notes;

    if (!VALID_BADGE_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Ongeldige badgestatus.' });
    }

    const scheduleCheck = validateBadgeSchedule(
      badgeType,
      req.body?.validFrom !== undefined ? req.body.validFrom : badge.validFrom,
      req.body?.validUntil !== undefined ? req.body.validUntil : badge.validUntil
    );
    if (scheduleCheck.error) {
      return res.status(400).json({ error: scheduleCheck.error });
    }

    let nextRoomIds = null;
    if (req.body?.roomIds !== undefined) {
      const roomCheck = await validateRoomIdsForCompany(db, req.body.roomIds, companyId);
      if (roomCheck.error) {
        return res.status(400).json({ error: roomCheck.error });
      }
      nextRoomIds = roomCheck.roomIds;
    } else if (companyId !== existing.companyId) {
      nextRoomIds = [];
    }

    const now = new Date().toISOString();
    const updated = await db.updateBadgeOwner({
      userId: existing.id,
      badgeId: badge.id,
      userFields: {
        email,
        firstName,
        lastName,
        phone,
        companyId,
        passwordHash: newPassword ? bcrypt.hashSync(newPassword, 10) : null,
        updatedAt: now
      },
      badgeFields: {
        companyId,
        badgeType,
        status,
        validFrom: scheduleCheck.validFrom,
        validUntil: scheduleCheck.validUntil,
        notes,
        updatedAt: now
      },
      nextRoomIds,
      grantedBy: req.user.id
    });

    broadcastChange('badgeowners', 'updated', { userId: updated.id, companyId });
    return res.status(200).json(updated);
  });

  // PATCH /api/badgeowners/:id/status -> Quick status switch (active | suspended | revoked)
  router.patch(
    '/:id/status',
    authenticate,
    requireRoles('superadmin', 'noc_admin', 'client'),
    async (req, res) => {
      const existing = await db.findBadgeOwnerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
      }
      if (req.user.role === 'client' && existing.companyId !== req.user.companyId) {
        return res.status(403).json({ error: 'Geen rechten op badgeowners van een andere company.' });
      }

      const status = String(req.body?.status || '').trim();
      if (!VALID_BADGE_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Status moet active, suspended of revoked zijn.' });
      }

      if (!existing.badge) {
        return res.status(404).json({ error: 'Badge niet gevonden.' });
      }

      const updated = await db.updateBadgeStatus(existing.id, status);
      broadcastChange('badgeowners', 'status_changed', {
        userId: updated.id,
        companyId: updated.companyId
      });

      return res.status(200).json(updated);
    }
  );

  // DELETE /api/badgeowners/:id -> Remove badgeowner, badge, and room access records (via ON DELETE CASCADE)
  router.delete(
    '/:id',
    authenticate,
    requireRoles('superadmin', 'noc_admin', 'client'),
    async (req, res) => {
      const existing = await db.findBadgeOwnerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
      }

      if (req.user.role === 'client' && existing.companyId !== req.user.companyId) {
        return res.status(403).json({ error: 'Geen rechten om badgeowners van een andere company te verwijderen.' });
      }

      await db.deleteUser(existing.id);
      broadcastChange('badgeowners', 'deleted', { userId: existing.id, companyId: existing.companyId });

      return res.status(200).json({ message: 'Badgeowner verwijderd.', id: existing.id });
    }
  );

  return router;
}
