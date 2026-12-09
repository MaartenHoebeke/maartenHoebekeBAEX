import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const STAFF_OR_CLIENT_ROLES = ['superadmin', 'noc_admin', 'security', 'client'];

export function createUsersRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/users -> Superadmin God Mode: inspect all system accounts
  router.get('/', authenticate, requireRoles('superadmin'), async (req, res) => {
    const role = req.query.role ? String(req.query.role) : null;
    const users = await db.listUsers({ role });
    return res.status(200).json(users);
  });

  // POST /api/users -> Superadmin creates staff (superadmin, noc_admin, security) or client accounts
  router.post('/', authenticate, requireRoles('superadmin'), async (req, res) => {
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
      if (!companyId || !(await db.findCompanyById(companyId))) {
        return res.status(400).json({ error: 'Een client moet gekoppeld worden aan een geldige company.' });
      }
    }

    if (await db.isEmailTaken(email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al geregistreerd.' });
    }

    const now = new Date().toISOString();
    const user = await db.createUser({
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
    });

    broadcastChange('users', 'created', { userId: user.id, companyId: user.companyId });
    if (role === 'client') {
      broadcastChange('clients', 'created', { userId: user.id, companyId: user.companyId });
    }

    return res.status(201).json(user);
  });

  // DELETE /api/users/:id -> Superadmin deletes an account (prevent deleting self)
  router.delete('/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ error: 'Je kan je eigen actieve superadmin-account niet verwijderen.' });
    }

    const existing = await db.findUserById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Gebruiker niet gevonden.' });
    }

    await db.deleteUser(existing.id);

    if (existing.role === 'badgeowner') {
      broadcastChange('badgeowners', 'deleted', { userId: existing.id, companyId: existing.companyId });
    }
    broadcastChange('users', 'deleted', { userId: existing.id, companyId: existing.companyId });
    if (existing.role === 'client') {
      broadcastChange('clients', 'deleted', { userId: existing.id, companyId: existing.companyId });
    }

    return res.status(200).json({ message: 'Gebruiker verwijderd.', id: existing.id });
  });

  return router;
}
