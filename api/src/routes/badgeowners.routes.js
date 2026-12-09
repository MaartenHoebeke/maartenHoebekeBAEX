import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const VALID_BADGE_TYPES = ['permanent', 'temporary'];
const VALID_BADGE_STATUSES = ['active', 'suspended', 'revoked'];

function validateRoomIdsForCompany(db, roomIds, companyId) {
  if (!Array.isArray(roomIds)) {
    return { error: 'roomIds moet een lijst van serverruimte-IDs zijn.' };
  }
  const uniqueIds = [...new Set(roomIds.map((id) => String(id).trim()).filter(Boolean))];
  for (const roomId of uniqueIds) {
    const room = db.state.serverRooms.find((r) => r.id === roomId);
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
    (req, res) => {
      let badgeOwners = db.state.users.filter((u) => u.role === 'badgeowner');

      if (req.user.role === 'client') {
        badgeOwners = badgeOwners.filter((u) => u.companyId === req.user.companyId);
      } else if (req.query.companyId) {
        badgeOwners = badgeOwners.filter((u) => u.companyId === String(req.query.companyId));
      }

      let enriched = badgeOwners.map((u) => db.enrichBadgeOwner(u));

      if (req.query.status) {
        const statusFilter = String(req.query.status);
        enriched = enriched.filter((b) => b.badge?.effectiveStatus === statusFilter);
      }
      if (req.query.badgeType) {
        const typeFilter = String(req.query.badgeType);
        enriched = enriched.filter((b) => b.badge?.badgeType === typeFilter);
      }
      if (req.query.search) {
        const q = String(req.query.search).trim().toLowerCase();
        enriched = enriched.filter(
          (b) =>
            b.fullName.toLowerCase().includes(q) ||
            b.email.toLowerCase().includes(q) ||
            (b.badge?.badgeCode || '').toLowerCase().includes(q) ||
            (b.companyName || '').toLowerCase().includes(q)
        );
      }

      return res.status(200).json(enriched);
    }
  );

  // GET /api/badgeowners/:id -> Detailed view with tenant/ownership enforcement
  router.get('/:id', authenticate, (req, res) => {
    const user = db.state.users.find((u) => u.id === req.params.id && u.role === 'badgeowner');
    if (!user) {
      return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
    }

    if (req.user.role === 'client' && user.companyId !== req.user.companyId) {
      return res.status(403).json({ error: 'Geen toegang tot badgeowners van een andere company.' });
    }
    if (req.user.role === 'badgeowner' && user.id !== req.user.id) {
      return res.status(403).json({ error: 'Je kan alleen je eigen badgegegevens raadplegen.' });
    }

    return res.status(200).json(db.enrichBadgeOwner(user));
  });

  // POST /api/badgeowners -> Superadmin, NOC Admin, and Client (creates permanent or temporary badgeowners)
  router.post('/', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const firstName = String(req.body?.firstName || '').trim();
    const lastName = String(req.body?.lastName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const badgeType = String(req.body?.badgeType || 'permanent').trim();
    const status = String(req.body?.status || 'active').trim();
    const notes = String(req.body?.notes || '').trim();
    const requestedCode = req.body?.badgeCode ? String(req.body.badgeCode).trim().toUpperCase() : '';
    const roomIdsInput = req.body?.roomIds ?? [];

    let companyId = req.body?.companyId ? String(req.body.companyId).trim() : '';
    if (req.user.role === 'client') {
      if (companyId && companyId !== req.user.companyId) {
        return res.status(403).json({
          error: 'Een client kan enkel badgeowners aanmaken voor zijn eigen company.'
        });
      }
      companyId = req.user.companyId;
    }

    if (!email || !email.includes('@') || !password || password.length < 6 || !firstName || !lastName) {
      return res.status(400).json({
        error: 'Geldig e-mailadres, wachtwoord (min. 6 tekens), voornaam en achternaam zijn verplicht.'
      });
    }

    if (!companyId || !db.state.companies.some((c) => c.id === companyId)) {
      return res.status(400).json({ error: 'Geldige company is verplicht.' });
    }

    if (db.state.users.some((u) => u.email.toLowerCase() === email)) {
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

    const roomCheck = validateRoomIdsForCompany(db, roomIdsInput, companyId);
    if (roomCheck.error) {
      return res.status(400).json({ error: roomCheck.error });
    }

    const badgeCode = requestedCode || db.generateNextBadgeCode();
    if (db.state.badges.some((b) => b.badgeCode.toUpperCase() === badgeCode)) {
      return res.status(409).json({ error: 'Deze badgeCode is al in gebruik.' });
    }

    const now = new Date().toISOString();
    const user = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      passwordHash: bcrypt.hashSync(password, 10),
      role: 'badgeowner',
      firstName,
      lastName,
      phone,
      companyId,
      createdAt: now,
      updatedAt: now
    };

    const badge = {
      id: `bdg-${crypto.randomUUID().slice(0, 8)}`,
      userId: user.id,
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
    };

    db.state.users.push(user);
    db.state.badges.push(badge);
    for (const roomId of roomCheck.roomIds) {
      db.state.badgeRoomAccess.push({
        badgeId: badge.id,
        roomId,
        grantedBy: req.user.id,
        grantedAt: now
      });
    }

    db.save();
    broadcastChange('badgeowners', 'created', { userId: user.id, companyId });

    return res.status(201).json(db.enrichBadgeOwner(user));
  });

  // PUT /api/badgeowners/:id -> Update badgeowner details, badge validity, and granular room access
  router.put('/:id', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), (req, res) => {
    const user = db.state.users.find((u) => u.id === req.params.id && u.role === 'badgeowner');
    if (!user) {
      return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
    }

    if (req.user.role === 'client' && user.companyId !== req.user.companyId) {
      return res.status(403).json({ error: 'Geen rechten om badgeowners van een andere company te wijzigen.' });
    }

    const badge = db.state.badges.find((b) => b.userId === user.id);
    if (!badge) {
      return res.status(404).json({ error: 'Badge record ontbreekt voor deze gebruiker.' });
    }

    let companyId = user.companyId;
    if (req.body?.companyId !== undefined && req.body.companyId !== user.companyId) {
      if (req.user.role === 'client') {
        return res.status(403).json({ error: 'Een client kan een badgeowner niet naar een andere company verplaatsen.' });
      }
      const requestedCompany = String(req.body.companyId).trim();
      if (!db.state.companies.some((c) => c.id === requestedCompany)) {
        return res.status(400).json({ error: 'Geldige company is verplicht.' });
      }
      companyId = requestedCompany;
    }

    const email =
      req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : user.email;
    const firstName =
      req.body?.firstName !== undefined ? String(req.body.firstName).trim() : user.firstName;
    const lastName =
      req.body?.lastName !== undefined ? String(req.body.lastName).trim() : user.lastName;
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : user.phone;
    const newPassword = req.body?.password !== undefined ? String(req.body.password) : '';

    if (!email || !email.includes('@') || !firstName || !lastName) {
      return res.status(400).json({ error: 'Voornaam, achternaam en geldig e-mailadres zijn verplicht.' });
    }
    if (db.state.users.some((u) => u.id !== user.id && u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }
    if (newPassword && newPassword.length < 6) {
      return res.status(400).json({ error: 'Nieuw wachtwoord moet minstens 6 tekens lang zijn.' });
    }

    const badgeType =
      req.body?.badgeType !== undefined ? String(req.body.badgeType).trim() : badge.badgeType;
    const status =
      req.body?.status !== undefined ? String(req.body.status).trim() : badge.status;
    const notes =
      req.body?.notes !== undefined ? String(req.body.notes).trim() : badge.notes;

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
      const roomCheck = validateRoomIdsForCompany(db, req.body.roomIds, companyId);
      if (roomCheck.error) {
        return res.status(400).json({ error: roomCheck.error });
      }
      nextRoomIds = roomCheck.roomIds;
    } else if (companyId !== user.companyId) {
      // Drop room permissions from previous company if company changed without explicit roomIds
      nextRoomIds = [];
    }

    const now = new Date().toISOString();
    user.email = email;
    user.firstName = firstName;
    user.lastName = lastName;
    user.phone = phone;
    user.companyId = companyId;
    if (newPassword) {
      user.passwordHash = bcrypt.hashSync(newPassword, 10);
    }
    user.updatedAt = now;

    badge.companyId = companyId;
    badge.badgeType = badgeType;
    badge.status = status;
    badge.validFrom = scheduleCheck.validFrom;
    badge.validUntil = scheduleCheck.validUntil;
    badge.notes = notes;
    badge.updatedAt = now;

    if (nextRoomIds !== null) {
      db.state.badgeRoomAccess = db.state.badgeRoomAccess.filter((a) => a.badgeId !== badge.id);
      for (const roomId of nextRoomIds) {
        db.state.badgeRoomAccess.push({
          badgeId: badge.id,
          roomId,
          grantedBy: req.user.id,
          grantedAt: now
        });
      }
    }

    db.save();
    broadcastChange('badgeowners', 'updated', { userId: user.id, companyId });

    return res.status(200).json(db.enrichBadgeOwner(user));
  });

  // PATCH /api/badgeowners/:id/status -> Quick status switch (active | suspended | revoked)
  router.patch(
    '/:id/status',
    authenticate,
    requireRoles('superadmin', 'noc_admin', 'client'),
    (req, res) => {
      const user = db.state.users.find((u) => u.id === req.params.id && u.role === 'badgeowner');
      if (!user) {
        return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
      }
      if (req.user.role === 'client' && user.companyId !== req.user.companyId) {
        return res.status(403).json({ error: 'Geen rechten op badgeowners van een andere company.' });
      }

      const status = String(req.body?.status || '').trim();
      if (!VALID_BADGE_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Status moet active, suspended of revoked zijn.' });
      }

      const badge = db.state.badges.find((b) => b.userId === user.id);
      if (!badge) {
        return res.status(404).json({ error: 'Badge niet gevonden.' });
      }

      badge.status = status;
      badge.updatedAt = new Date().toISOString();
      db.save();
      broadcastChange('badgeowners', 'status_changed', { userId: user.id, companyId: user.companyId });

      return res.status(200).json(db.enrichBadgeOwner(user));
    }
  );

  // DELETE /api/badgeowners/:id -> Remove badgeowner, badge, and room access records
  router.delete(
    '/:id',
    authenticate,
    requireRoles('superadmin', 'noc_admin', 'client'),
    (req, res) => {
      const idx = db.state.users.findIndex((u) => u.id === req.params.id && u.role === 'badgeowner');
      if (idx === -1) {
        return res.status(404).json({ error: 'Badgeowner niet gevonden.' });
      }

      const user = db.state.users[idx];
      if (req.user.role === 'client' && user.companyId !== req.user.companyId) {
        return res.status(403).json({ error: 'Geen rechten om badgeowners van een andere company te verwijderen.' });
      }

      const badgeIds = db.state.badges.filter((b) => b.userId === user.id).map((b) => b.id);
      db.state.users.splice(idx, 1);
      db.state.badges = db.state.badges.filter((b) => b.userId !== user.id);
      db.state.badgeRoomAccess = db.state.badgeRoomAccess.filter(
        (a) => !badgeIds.includes(a.badgeId)
      );

      db.save();
      broadcastChange('badgeowners', 'deleted', { userId: user.id, companyId: user.companyId });

      return res.status(200).json({ message: 'Badgeowner verwijderd.', id: user.id });
    }
  );

  return router;
}
