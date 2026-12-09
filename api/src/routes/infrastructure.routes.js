import { Router } from 'express';
import crypto from 'node:crypto';

const VALID_SECURITY_LEVELS = ['standard', 'high', 'critical'];

export function createInfrastructureRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/infrastructure -> Hierarchical Datacenters -> Halls -> ServerRooms
  router.get('/infrastructure', authenticate, async (req, res) => {
    const isTenantScoped = req.user.role === 'client' || req.user.role === 'badgeowner';
    const tree = await db.getInfrastructureTree({
      companyId: isTenantScoped ? req.user.companyId : null
    });
    return res.status(200).json(tree);
  });

  // POST /api/datacenters -> Superadmin only
  router.post('/datacenters', authenticate, requireRoles('superadmin'), async (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const location = String(req.body?.location || '').trim();

    if (!code || !name || !location) {
      return res.status(400).json({ error: 'Code, naam en locatie zijn verplicht.' });
    }

    if (await db.findDatacenterByCode(code)) {
      return res.status(409).json({ error: 'Er bestaat al een datacenter met deze code.' });
    }

    const dc = await db.createDatacenter({
      id: `dc-${crypto.randomUUID().slice(0, 8)}`,
      code,
      name,
      location,
      createdAt: new Date().toISOString()
    });

    broadcastChange('infrastructure', 'created', { datacenterId: dc.id });
    return res.status(201).json(dc);
  });

  // DELETE /api/datacenters/:id -> Superadmin only (409 if halls exist)
  router.delete('/datacenters/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findDatacenterById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Datacenter niet gevonden.' });
    }

    if (await db.datacenterHasHalls(existing.id)) {
      return res.status(409).json({
        error: 'Datacenter kan niet verwijderd worden zolang er zalen aan gekoppeld zijn.'
      });
    }

    await db.deleteDatacenter(existing.id);
    broadcastChange('infrastructure', 'deleted', { datacenterId: existing.id });

    return res.status(200).json({ message: 'Datacenter verwijderd.', id: existing.id });
  });

  // POST /api/halls -> Superadmin only
  router.post('/halls', authenticate, requireRoles('superadmin'), async (req, res) => {
    const datacenterId = String(req.body?.datacenterId || '').trim();
    const name = String(req.body?.name || '').trim();
    const floor = String(req.body?.floor || '').trim();

    if (!datacenterId || !name || !floor) {
      return res.status(400).json({ error: 'Datacenter, zaalnaam en verdieping zijn verplicht.' });
    }

    if (!(await db.findDatacenterById(datacenterId))) {
      return res.status(404).json({ error: 'Datacenter niet gevonden.' });
    }

    if (await db.hallExistsInDatacenter(datacenterId, name)) {
      return res.status(409).json({ error: 'Deze zaal bestaat al in dit datacenter.' });
    }

    const hall = await db.createHall({
      id: `hall-${crypto.randomUUID().slice(0, 8)}`,
      datacenterId,
      name,
      floor,
      createdAt: new Date().toISOString()
    });

    broadcastChange('infrastructure', 'created', { hallId: hall.id });
    return res.status(201).json(hall);
  });

  // DELETE /api/halls/:id -> Superadmin only (409 if rooms exist)
  router.delete('/halls/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findHallById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }

    if (await db.hallHasRooms(existing.id)) {
      return res.status(409).json({
        error: 'Zaal kan niet verwijderd worden zolang er serverruimtes in aanwezig zijn.'
      });
    }

    await db.deleteHall(existing.id);
    broadcastChange('infrastructure', 'deleted', { hallId: existing.id });

    return res.status(200).json({ message: 'Zaal verwijderd.', id: existing.id });
  });

  // GET /api/rooms -> Flat enriched list of server rooms (filtered for Client/Badgeowner)
  router.get('/rooms', authenticate, async (req, res) => {
    let companyId = null;
    if (req.user.role === 'client' || req.user.role === 'badgeowner') {
      companyId = req.user.companyId;
    } else if (req.query.companyId) {
      companyId = String(req.query.companyId);
    }

    const rooms = await db.listRooms({ companyId });
    return res.status(200).json(rooms);
  });

  // POST /api/rooms -> Superadmin creates a new server room inside a hall for a company
  router.post('/rooms', authenticate, requireRoles('superadmin'), async (req, res) => {
    const hallId = String(req.body?.hallId || '').trim();
    const companyId = String(req.body?.companyId || '').trim();
    const name = String(req.body?.name || '').trim();
    const rackCount = Number(req.body?.rackCount ?? 10);
    const securityLevel = String(req.body?.securityLevel || 'standard').trim();

    if (!hallId || !companyId || !name) {
      return res.status(400).json({ error: 'Zaal, company en ruimtenaam zijn verplicht.' });
    }
    if (!Number.isFinite(rackCount) || rackCount < 1) {
      return res.status(400).json({ error: 'Aantal racks moet minimaal 1 zijn.' });
    }
    if (!VALID_SECURITY_LEVELS.includes(securityLevel)) {
      return res.status(400).json({ error: 'Ongeldig beveiligingsniveau.' });
    }

    if (!(await db.findHallById(hallId))) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }
    if (!(await db.findCompanyById(companyId))) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const room = await db.createRoom({
      id: `room-${crypto.randomUUID().slice(0, 8)}`,
      hallId,
      companyId,
      name,
      rackCount,
      securityLevel,
      createdAt: new Date().toISOString()
    });

    broadcastChange('infrastructure', 'created', { roomId: room.id, companyId });
    return res.status(201).json(room);
  });

  // PUT /api/rooms/:id -> Superadmin updates a server room
  router.put('/rooms/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findRoomById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
    }

    const hallId = req.body?.hallId !== undefined ? String(req.body.hallId).trim() : existing.hallId;
    const companyId =
      req.body?.companyId !== undefined ? String(req.body.companyId).trim() : existing.companyId;
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : existing.name;
    const rackCount =
      req.body?.rackCount !== undefined ? Number(req.body.rackCount) : existing.rackCount;
    const securityLevel =
      req.body?.securityLevel !== undefined
        ? String(req.body.securityLevel).trim()
        : existing.securityLevel;

    if (!name || !Number.isFinite(rackCount) || rackCount < 1) {
      return res.status(400).json({ error: 'Geldige naam en aantal racks (>= 1) zijn verplicht.' });
    }
    if (!VALID_SECURITY_LEVELS.includes(securityLevel)) {
      return res.status(400).json({ error: 'Ongeldig beveiligingsniveau.' });
    }
    if (!(await db.findHallById(hallId))) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }
    if (!(await db.findCompanyById(companyId))) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const updated = await db.updateRoom(
      existing.id,
      { hallId, companyId, name, rackCount, securityLevel },
      { clearAccessIfCompanyChanged: companyId !== existing.companyId }
    );

    broadcastChange('infrastructure', 'updated', { roomId: updated.id, companyId });
    return res.status(200).json(updated);
  });

  // DELETE /api/rooms/:id -> Superadmin deletes a server room (cascades badge_room_access)
  router.delete('/rooms/:id', authenticate, requireRoles('superadmin'), async (req, res) => {
    const existing = await db.findRoomById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
    }

    await db.deleteRoom(existing.id);

    broadcastChange('infrastructure', 'deleted', { roomId: existing.id, companyId: existing.companyId });
    broadcastChange('badgeowners', 'updated', { companyId: existing.companyId });

    return res.status(200).json({ message: 'Serverruimte verwijderd.', id: existing.id });
  });

  return router;
}
