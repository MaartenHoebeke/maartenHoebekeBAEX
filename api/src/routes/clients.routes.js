import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export function createClientsRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/clients -> Superadmin & NOC Admin see all; Client sees fellow clients of same company
  router.get('/', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), (req, res) => {
    let clients = db.state.users.filter((u) => u.role === 'client');

    if (req.user.role === 'client') {
      clients = clients.filter((c) => c.companyId === req.user.companyId);
    } else if (req.query.companyId) {
      clients = clients.filter((c) => c.companyId === String(req.query.companyId));
    }

    return res.status(200).json(clients.map((c) => db.sanitizeUser(c)));
  });

  // POST /api/clients -> Superadmin & NOC Admin create a client linked to a company
  router.post('/', authenticate, requireRoles('superadmin', 'noc_admin'), (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const firstName = String(req.body?.firstName || '').trim();
    const lastName = String(req.body?.lastName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const companyId = String(req.body?.companyId || '').trim();

    if (!email || !email.includes('@') || !password || password.length < 6 || !firstName || !lastName) {
      return res.status(400).json({
        error: 'Geldig e-mailadres, wachtwoord (min. 6 tekens), voornaam en achternaam zijn verplicht.'
      });
    }

    if (!companyId || !db.state.companies.some((c) => c.id === companyId)) {
      return res.status(400).json({ error: 'Elke client moet deel uitmaken van een geldige company.' });
    }

    if (db.state.users.some((u) => u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al geregistreerd.' });
    }

    const now = new Date().toISOString();
    const client = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      email,
      passwordHash: bcrypt.hashSync(password, 10),
      role: 'client',
      firstName,
      lastName,
      phone,
      companyId,
      createdAt: now,
      updatedAt: now
    };

    db.state.users.push(client);
    db.save();
    broadcastChange('clients', 'created', { userId: client.id, companyId });

    return res.status(201).json(db.sanitizeUser(client));
  });

  // PUT /api/clients/:id -> Superadmin & NOC Admin update client details or company
  router.put('/:id', authenticate, requireRoles('superadmin', 'noc_admin'), (req, res) => {
    const client = db.state.users.find((u) => u.id === req.params.id && u.role === 'client');
    if (!client) {
      return res.status(404).json({ error: 'Client niet gevonden.' });
    }

    const email =
      req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : client.email;
    const firstName =
      req.body?.firstName !== undefined ? String(req.body.firstName).trim() : client.firstName;
    const lastName =
      req.body?.lastName !== undefined ? String(req.body.lastName).trim() : client.lastName;
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : client.phone;
    const companyId =
      req.body?.companyId !== undefined ? String(req.body.companyId).trim() : client.companyId;
    const newPassword = req.body?.password !== undefined ? String(req.body.password) : '';

    if (!email || !email.includes('@') || !firstName || !lastName) {
      return res.status(400).json({ error: 'Voornaam, achternaam en geldig e-mailadres zijn verplicht.' });
    }
    if (!companyId || !db.state.companies.some((c) => c.id === companyId)) {
      return res.status(400).json({ error: 'Geldige company is verplicht.' });
    }
    if (db.state.users.some((u) => u.id !== client.id && u.email.toLowerCase() === email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }
    if (newPassword && newPassword.length < 6) {
      return res.status(400).json({ error: 'Nieuw wachtwoord moet minstens 6 tekens lang zijn.' });
    }

    client.email = email;
    client.firstName = firstName;
    client.lastName = lastName;
    client.phone = phone;
    client.companyId = companyId;
    if (newPassword) {
      client.passwordHash = bcrypt.hashSync(newPassword, 10);
    }
    client.updatedAt = new Date().toISOString();

    db.save();
    broadcastChange('clients', 'updated', { userId: client.id, companyId });

    return res.status(200).json(db.sanitizeUser(client));
  });

  // DELETE /api/clients/:id -> Superadmin & NOC Admin remove a client account
  router.delete('/:id', authenticate, requireRoles('superadmin', 'noc_admin'), (req, res) => {
    const idx = db.state.users.findIndex((u) => u.id === req.params.id && u.role === 'client');
    if (idx === -1) {
      return res.status(404).json({ error: 'Client niet gevonden.' });
    }

    const [removed] = db.state.users.splice(idx, 1);
    db.save();
    broadcastChange('clients', 'deleted', { userId: removed.id, companyId: removed.companyId });

    return res.status(200).json({ message: 'Client verwijderd.', id: removed.id });
  });

  return router;
}
