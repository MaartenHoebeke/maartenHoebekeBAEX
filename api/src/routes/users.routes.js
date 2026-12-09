import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const STAFF_OR_CLIENT_ROLES = ['superadmin', 'noc_admin', 'security', 'client'];

export function createUsersRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/users -> Superadmin God Mode: inspect all system accounts
  router.get('/', authenticate, requireRoles('superadmin'), (req, res) => {
    let users = db.state.users;
    if (req.query.role) {
      users = users.filter((u) => u.role === String(req.query.role));
    }
    return res.status(200).json(users.map((u) => db.sanitizeUser(u)));
  });

  // POST /api/users -> Superadmin creates staff (superadmin, noc_admin, security) or client accounts
  router.post('/', authenticate, requireRoles('superadmin'), (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const role = String(req.body?.role || '').trim();
    const firstName = String(req.body?.firstName || '').trim();
    const lastName = String(req.body?.lastName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const companyId = req.body?.companyId ? String(req.body.companyId).trim() : null;

    if (!email || !email.includes('@') || !password || password.length < 6 || !firstName || !lastName) {
      return res.status(400).json({
        error: 'Geldig e-mailadres, wachtwoord (min. 6 tekens), voornaam en achternaam zijn verplicht.'
      });
    }

    if (!STAFF_OR_CLIENT_ROLES.includes(role)) {
      return res.status(400).json({
        error: 'Ongeldige rol. Gebruik /api/badgeowners om badgeowners met badge aan te maken.'
      });
    }

    if (role === 'client') {
      if (!companyId || !db.state.companies.some((c) => c.id === companyId)) {
        return res.status(400).json({ error: 'Een client moet gekoppeld worden aan een geldige company.' });
      }
    }

    if (db.state.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al geregistreerd.' });
    }

    const now = new Date().toISOString();
    const user = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      passwordHash: bcrypt.hashSync(password, 10),
      role,
      firstName,
      lastName,
      phone,
      companyId: role === 'client' ? companyId : null,
      createdAt: now,
      updatedAt: now
    };

    db.state.users.push(user);
    db.save();
    broadcastChange('users', 'created', { userId: user.id, companyId: user.companyId });
    if (role === 'client') {
      broadcastChange('clients', 'created', { userId: user.id, companyId: user.companyId });
    }

    return res.status(201).json(db.sanitizeUser(user));
  });

  // DELETE /api/users/:id -> Superadmin deletes an account (prevent deleting self)
  router.delete('/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Je kan je eigen actieve superadmin-account niet verwijderen.' });
    }

    const idx = db.state.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Gebruiker niet gevonden.' });
    }

    const [removed] = db.state.users.splice(idx, 1);

    // Clean up badge + room access if a badgeowner account was removed here
    if (removed.role === 'badgeowner') {
      const removedBadges = db.state.badges
        .filter((b) => b.userId === removed.id)
        .map((b) => b.id);
      db.state.badges = db.state.badges.filter((b) => b.userId !== removed.id);
      db.state.badgeRoomAccess = db.state.badgeRoomAccess.filter(
        (a) => !removedBadges.includes(a.badgeId)
      );
      broadcastChange('badgeowners', 'deleted', { userId: removed.id, companyId: removed.companyId });
    }

    db.save();
    broadcastChange('users', 'deleted', { userId: removed.id, companyId: removed.companyId });
    if (removed.role === 'client') {
      broadcastChange('clients', 'deleted', { userId: removed.id, companyId: removed.companyId });
    }

    return res.status(200).json({ message: 'Gebruiker verwijderd.', id: removed.id });
  });

  return router;
}
