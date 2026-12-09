import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

export function createClientsRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/clients -> Superadmin & NOC Admin see all; Client sees fellow clients of same company
  router.get('/', authenticate, requireRoles('superadmin', 'noc_admin', 'client'), async (req, res) => {
    let companyId = null;
    if (req.user.role === 'client') {
      companyId = req.user.companyId;
    } else if (req.query.companyId) {
      companyId = String(req.query.companyId);
    }

    const clients = await db.listClients({ companyId });
    return res.status(200).json(clients);
  });

  // POST /api/clients -> Superadmin & NOC Admin create a client linked to a company
  router.post('/', authenticate, requireRoles('superadmin', 'noc_admin'), async (req, res) => {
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

    if (!companyId || !(await db.findCompanyById(companyId))) {
      return res.status(400).json({ error: 'Elke client moet deel uitmaken van een geldige company.' });
    }

    if (await db.isEmailTaken(email)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al geregistreerd.' });
    }

    const now = new Date().toISOString();
    const client = await db.createUser({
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
    });

    broadcastChange('clients', 'created', { userId: client.id, companyId });
    return res.status(201).json(client);
  });

  // PUT /api/clients/:id -> Superadmin & NOC Admin update client details or company
  router.put('/:id', authenticate, requireRoles('superadmin', 'noc_admin'), async (req, res) => {
    const existing = await db.findClientById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Client niet gevonden.' });
    }

    const email =
      req.body?.email !== undefined ? String(req.body.email).trim().toLowerCase() : existing.email;
    const firstName =
      req.body?.firstName !== undefined ? String(req.body.firstName).trim() : existing.firstName;
    const lastName =
      req.body?.lastName !== undefined ? String(req.body.lastName).trim() : existing.lastName;
    const phone = req.body?.phone !== undefined ? String(req.body.phone).trim() : existing.phone;
    const companyId =
      req.body?.companyId !== undefined ? String(req.body.companyId).trim() : existing.companyId;
    const newPassword = req.body?.password !== undefined ? String(req.body.password) : '';

    if (!email || !email.includes('@') || !firstName || !lastName) {
      return res.status(400).json({ error: 'Voornaam, achternaam en geldig e-mailadres zijn verplicht.' });
    }
    if (!companyId || !(await db.findCompanyById(companyId))) {
      return res.status(400).json({ error: 'Geldige company is verplicht.' });
    }
    if (await db.isEmailTaken(email, existing.id)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }
    if (newPassword && newPassword.length < 6) {
      return res.status(400).json({ error: 'Nieuw wachtwoord moet minstens 6 tekens lang zijn.' });
    }

    const updated = await db.updateClient(existing.id, {
      email,
      firstName,
      lastName,
      phone,
      companyId,
      passwordHash: newPassword ? bcrypt.hashSync(newPassword, 10) : null,
      updatedAt: new Date().toISOString()
    });

    broadcastChange('clients', 'updated', { userId: updated.id, companyId });
    return res.status(200).json(updated);
  });

  // DELETE /api/clients/:id -> Superadmin & NOC Admin remove a client account
  router.delete('/:id', authenticate, requireRoles('superadmin', 'noc_admin'), async (req, res) => {
    const existing = await db.findClientById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Client niet gevonden.' });
    }

    await db.deleteUser(existing.id);
    broadcastChange('clients', 'deleted', { userId: existing.id, companyId: existing.companyId });

    return res.status(200).json({ message: 'Client verwijderd.', id: existing.id });
  });

  return router;
}
