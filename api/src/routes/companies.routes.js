import { Router } from 'express';
import crypto from 'node:crypto';

export function createCompaniesRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/companies -> Superadmin/NOC/Security see all; Client/Badgeowner see only their own company
  router.get('/', authenticate, (req, res) => {
    let companies = db.state.companies;
    if (req.user.role === 'client' || req.user.role === 'badgeowner') {
      companies = companies.filter((c) => c.id === req.user.companyId);
    }

    const enriched = companies.map((company) => ({
      ...company,
      roomCount: db.state.serverRooms.filter((r) => r.companyId === company.id).length,
      clientCount: db.state.users.filter((u) => u.role === 'client' && u.companyId === company.id).length,
      badgeOwnerCount: db.state.users.filter((u) => u.role === 'badgeowner' && u.companyId === company.id).length
    }));

    return res.status(200).json(enriched);
  });

  // POST /api/companies -> Superadmin creates a new tenant company
  router.post('/', authenticate, requireRoles('superadmin'), (req, res) => {
    const name = String(req.body?.name || '').trim();
    const vatNumber = String(req.body?.vatNumber || '').trim();
    const contactEmail = String(req.body?.contactEmail || '').trim().toLowerCase();

    if (!name || !contactEmail || !contactEmail.includes('@')) {
      return res.status(400).json({ error: 'Bedrijfsnaam en geldig contact-e-mailadres zijn verplicht.' });
    }

    const exists = db.state.companies.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      return res.status(409).json({ error: 'Er bestaat al een company met deze naam.' });
    }

    const company = {
      id: `comp-${crypto.randomUUID().slice(0, 8)}`,
      name,
      vatNumber,
      contactEmail,
      createdAt: new Date().toISOString()
    };

    db.state.companies.push(company);
    db.save();
    broadcastChange('companies', 'created', { companyId: company.id });

    return res.status(201).json(company);
  });

  // PUT /api/companies/:id -> Superadmin updates company metadata
  router.put('/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const company = db.state.companies.find((c) => c.id === req.params.id);
    if (!company) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : company.name;
    const vatNumber =
      req.body?.vatNumber !== undefined ? String(req.body.vatNumber).trim() : company.vatNumber;
    const contactEmail =
      req.body?.contactEmail !== undefined
        ? String(req.body.contactEmail).trim().toLowerCase()
        : company.contactEmail;

    if (!name || !contactEmail || !contactEmail.includes('@')) {
      return res.status(400).json({ error: 'Bedrijfsnaam en geldig contact-e-mailadres zijn verplicht.' });
    }

    const duplicate = db.state.companies.find(
      (c) => c.id !== company.id && c.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Er bestaat al een company met deze naam.' });
    }

    company.name = name;
    company.vatNumber = vatNumber;
    company.contactEmail = contactEmail;
    db.save();
    broadcastChange('companies', 'updated', { companyId: company.id });

    return res.status(200).json(company);
  });

  // DELETE /api/companies/:id -> Superadmin deletes company if no rooms or users depend on it
  router.delete('/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const idx = db.state.companies.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const hasRooms = db.state.serverRooms.some((r) => r.companyId === req.params.id);
    const hasUsers = db.state.users.some((u) => u.companyId === req.params.id);
    if (hasRooms || hasUsers) {
      return res.status(409).json({
        error: 'Company kan niet verwijderd worden zolang er serverruimtes of gebruikers aan gekoppeld zijn.'
      });
    }

    const [removed] = db.state.companies.splice(idx, 1);
    db.save();
    broadcastChange('companies', 'deleted', { companyId: removed.id });

    return res.status(200).json({ message: 'Company verwijderd.', id: removed.id });
  });

  return router;
}
