import { Router } from 'express';
import crypto from 'node:crypto';

export function createCompaniesRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/companies -> Superadmin/NOC/Security see all; Client/Badgeowner see only their own company
  router.get('/', authenticate, async (req, res) => {
    const companyId =
      req.user.role === 'client' || req.user.role === 'badgeowner' ? req.user.companyId : null;
    const companies = await db.listCompanies({ companyId });
    return res.status(200).json(companies);
  });

  // POST /api/companies -> Superadmin creates a new tenant company
  router.post('/', authenticate, requireRoles('superadmin'), async (req, res) => {
    const name = String(req.body?.name || '').trim();
    const vatNumber = String(req.body?.vatNumber || '').trim();
    const contactEmail = String(req.body?.contactEmail || '').trim().toLowerCase();

    if (!name || !contactEmail || !contactEmail.includes('@')) {
      return res.status(400).json({ error: 'Bedrijfsnaam en geldig contact-e-mailadres zijn verplicht.' });
    }

    if (await db.findCompanyByName(name)) {
      return res.status(409).json({ error: 'Er bestaat al een company met deze naam.' });
    }

    const company = await db.createCompany({
      id: `comp-${crypto.randomUUID().slice(0, 8)}`,
      name,
      vatNumber,
      contactEmail,
      createdAt: new Date().toISOString()
    });

    broadcastChange('companies', 'created', { companyId: company.id });
    return res.status(201).json(company);
  });

  // PUT /api/companies/:id -> Superadmin updates company metadata
  router.put('/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findCompanyById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const vatNumber =
      req.body?.vatNumber !== undefined ? String(req.body.vatNumber).trim() : existing.vatNumber;
    const contactEmail =
      req.body?.contactEmail !== undefined
        ? String(req.body.contactEmail).trim().toLowerCase()
        : existing.contactEmail;

    if (!name || !contactEmail || !contactEmail.includes('@')) {
      return res.status(400).json({ error: 'Bedrijfsnaam en geldig contact-e-mailadres zijn verplicht.' });
    }

    if (await db.findCompanyByName(name, existing.id)) {
      return res.status(409).json({ error: 'Er bestaat al een company met deze naam.' });
    }

    const updated = await db.updateCompany(existing.id, { name, vatNumber, contactEmail });
    broadcastChange('companies', 'updated', { companyId: updated.id });

    return res.status(200).json(updated);
  });

  // DELETE /api/companies/:id -> Superadmin deletes company if no rooms or users depend on it
  router.delete('/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findCompanyById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    if (await db.companyHasDependencies(existing.id)) {
      return res.status(409).json({
        error: 'Company kan niet verwijderd worden zolang er serverruimtes of gebruikers aan gekoppeld zijn.'
      });
    }

    await db.deleteCompany(existing.id);
    broadcastChange('companies', 'deleted', { companyId: existing.id });

    return res.status(200).json({ message: 'Company verwijderd.', id: existing.id });
  });

  return router;
}
