import { Router } from 'express';
import crypto from 'node:crypto';

const VALID_SECURITY_LEVELS = ['standard', 'high', 'critical'];

export function createInfrastructureRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate, requireRoles } = authMiddleware;

  // GET /api/infrastructure -> Hierarchical Datacenters -> Halls -> ServerRooms
  // Client/Badgeowner only see server rooms owned by their company.
  router.get('/infrastructure', authenticate, (req, res) => {
    const isTenantScoped = req.user.role === 'client' || req.user.role === 'badgeowner';

    const tree = db.state.datacenters.map((dc) => {
      const halls = db.state.halls
        .filter((h) => h.datacenterId === dc.id)
        .map((hall) => {
          let rooms = db.state.serverRooms.filter((r) => r.hallId === hall.id);
          if (isTenantScoped) {
            rooms = rooms.filter((r) => r.companyId === req.user.companyId);
          }
          return {
            ...hall,
            rooms: rooms.map((r) => db.enrichRoom(r))
          };
        });

      return {
        ...dc,
        halls
      };
    });

    return res.status(200).json(tree);
  });

  // POST /api/datacenters -> Superadmin only
  router.post('/datacenters', authenticate, requireRoles('superadmin'), (req, res) => {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const location = String(req.body?.location || '').trim();

    if (!code || !name || !location) {
      return res.status(400).json({ error: 'Code, naam en locatie zijn verplicht.' });
    }

    const exists = db.state.datacenters.find((dc) => dc.code.toUpperCase() === code);
    if (exists) {
      return res.status(409).json({ error: 'Er bestaat al een datacenter met deze code.' });
    }

    const dc = {
      id: `dc-${crypto.randomUUID().slice(0, 8)}`,
      code,
      name,
      location,
      createdAt: new Date().toISOString()
    };

    db.state.datacenters.push(dc);
    db.save();
    broadcastChange('infrastructure', 'created', { datacenterId: dc.id });

    return res.status(201).json(dc);
  });

  // DELETE /api/datacenters/:id -> Superadmin only (409 if halls exist)
  router.delete('/datacenters/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const idx = db.state.datacenters.findIndex((dc) => dc.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Datacenter niet gevonden.' });
    }

    const hasHalls = db.state.halls.some((h) => h.datacenterId === req.params.id);
    if (hasHalls) {
      return res.status(409).json({
        error: 'Datacenter kan niet verwijderd worden zolang er zalen aan gekoppeld zijn.'
      });
    }

    const [removed] = db.state.datacenters.splice(idx, 1);
    db.save();
    broadcastChange('infrastructure', 'deleted', { datacenterId: removed.id });

    return res.status(200).json({ message: 'Datacenter verwijderd.', id: removed.id });
  });

  // POST /api/halls -> Superadmin only
  router.post('/halls', authenticate, requireRoles('superadmin'), (req, res) => {
    const datacenterId = String(req.body?.datacenterId || '').trim();
    const name = String(req.body?.name || '').trim();
    const floor = String(req.body?.floor || '').trim();

    if (!datacenterId || !name || !floor) {
      return res.status(400).json({ error: 'Datacenter, zaalnaam en verdieping zijn verplicht.' });
    }

    const dc = db.state.datacenters.find((d) => d.id === datacenterId);
    if (!dc) {
      return res.status(404).json({ error: 'Datacenter niet gevonden.' });
    }

    const duplicate = db.state.halls.find(
      (h) => h.datacenterId === datacenterId && h.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Deze zaal bestaat al in dit datacenter.' });
    }

    const hall = {
      id: `hall-${crypto.randomUUID().slice(0, 8)}`,
      datacenterId,
      name,
      floor,
      createdAt: new Date().toISOString()
    };

    db.state.halls.push(hall);
    db.save();
    broadcastChange('infrastructure', 'created', { hallId: hall.id });

    return res.status(201).json(hall);
  });

  // DELETE /api/halls/:id -> Superadmin only (409 if rooms exist)
  router.delete('/halls/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const idx = db.state.halls.findIndex((h) => h.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }

    const hasRooms = db.state.serverRooms.some((r) => r.hallId === req.params.id);
    if (hasRooms) {
      return res.status(409).json({
        error: 'Zaal kan niet verwijderd worden zolang er serverruimtes in aanwezig zijn.'
      });
    }

    const [removed] = db.state.halls.splice(idx, 1);
    db.save();
    broadcastChange('infrastructure', 'deleted', { hallId: removed.id });

    return res.status(200).json({ message: 'Zaal verwijderd.', id: removed.id });
  });

  // GET /api/rooms -> Flat enriched list of server rooms (filtered for Client/Badgeowner)
  router.get('/rooms', authenticate, (req, res) => {
    let rooms = db.state.serverRooms;

    if (req.user.role === 'client' || req.user.role === 'badgeowner') {
      rooms = rooms.filter((r) => r.companyId === req.user.companyId);
    } else if (req.query.companyId) {
      rooms = rooms.filter((r) => r.companyId === String(req.query.companyId));
    }

    return res.status(200).json(rooms.map((r) => db.enrichRoom(r)));
  });

  // POST /api/rooms -> Superadmin creates a new server room inside a hall for a company
  router.post('/rooms', authenticate, requireRoles('superadmin'), (req, res) => {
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

    if (!db.state.halls.some((h) => h.id === hallId)) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }
    if (!db.state.companies.some((c) => c.id === companyId)) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    const room = {
      id: `room-${crypto.randomUUID().slice(0, 8)}`,
      hallId,
      companyId,
      name,
      rackCount,
      securityLevel,
      createdAt: new Date().toISOString()
    };

    db.state.serverRooms.push(room);
    db.save();
    broadcastChange('infrastructure', 'created', { roomId: room.id, companyId });

    return res.status(201).json(db.enrichRoom(room));
  });

  // PUT /api/rooms/:id -> Superadmin updates a server room
  router.put('/rooms/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const room = db.state.serverRooms.find((r) => r.id === req.params.id);
    if (!room) {
      return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
    }

    const hallId = req.body?.hallId !== undefined ? String(req.body.hallId).trim() : room.hallId;
    const companyId =
      req.body?.companyId !== undefined ? String(req.body.companyId).trim() : room.companyId;
    const name = req.body?.name !== undefined ? String(req.body.name).trim() : room.name;
    const rackCount =
      req.body?.rackCount !== undefined ? Number(req.body.rackCount) : room.rackCount;
    const securityLevel =
      req.body?.securityLevel !== undefined
        ? String(req.body.securityLevel).trim()
        : room.securityLevel;

    if (!name || !Number.isFinite(rackCount) || rackCount < 1) {
      return res.status(400).json({ error: 'Geldige naam en aantal racks (>= 1) zijn verplicht.' });
    }
    if (!VALID_SECURITY_LEVELS.includes(securityLevel)) {
      return res.status(400).json({ error: 'Ongeldig beveiligingsniveau.' });
    }
    if (!db.state.halls.some((h) => h.id === hallId)) {
      return res.status(404).json({ error: 'Zaal niet gevonden.' });
    }
    if (!db.state.companies.some((c) => c.id === companyId)) {
      return res.status(404).json({ error: 'Company niet gevonden.' });
    }

    // If room ownership changes, drop stale badgeRoomAccess from the old company to uphold tenant rules.
    if (companyId !== room.companyId) {
      db.state.badgeRoomAccess = db.state.badgeRoomAccess.filter((a) => a.roomId !== room.id);
    }

    room.hallId = hallId;
    room.companyId = companyId;
    room.name = name;
    room.rackCount = rackCount;
    room.securityLevel = securityLevel;
    db.save();

    broadcastChange('infrastructure', 'updated', { roomId: room.id, companyId });
    return res.status(200).json(db.enrichRoom(room));
  });

  // DELETE /api/rooms/:id -> Superadmin deletes a server room and cleans up badge permissions
  router.delete('/rooms/:id', authenticate, requireRoles('superadmin'), (req, res) => {
    const idx = db.state.serverRooms.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Serverruimte niet gevonden.' });
    }

    const [removed] = db.state.serverRooms.splice(idx, 1);
    db.state.badgeRoomAccess = db.state.badgeRoomAccess.filter((a) => a.roomId !== removed.id);
    db.save();

    broadcastChange('infrastructure', 'deleted', { roomId: removed.id, companyId: removed.companyId });
    broadcastChange('badgeowners', 'updated', { companyId: removed.companyId });

    return res.status(200).json({ message: 'Serverruimte verwijderd.', id: removed.id });
  });

  return router;
}
