import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { config } from '../config.js';
import { computeEffectiveBadgeStatus, createSeedData } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCHEMA_PATH = path.resolve(__dirname, '../../sql/schema.sql');

function toMysqlDateTime(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * MySQL-backed relational repository using mysql2/promise connection pooling.
 * Automatically creates the database, applies api/sql/schema.sql, and seeds initial
 * data when the users table is empty.
 */
export class MysqlDatabase {
  constructor(dbConfig = {}) {
    this.dbConfig = {
      host: dbConfig.host || config.db.host,
      port: Number(dbConfig.port || config.db.port),
      user: dbConfig.user || config.db.user,
      password: dbConfig.password ?? config.db.password,
      database: dbConfig.database || config.db.database
    };
    this.pool = null;
  }

  async init() {
    // Ensure target schema database exists before opening the connection pool.
    const adminConn = await mysql.createConnection({
      host: this.dbConfig.host,
      port: this.dbConfig.port,
      user: this.dbConfig.user,
      password: this.dbConfig.password
    });

    const safeDbName = this.dbConfig.database.replace(/`/g, '');
    await adminConn.query(
      `CREATE DATABASE IF NOT EXISTS \`${safeDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await adminConn.end();

    this.pool = mysql.createPool({
      host: this.dbConfig.host,
      port: this.dbConfig.port,
      user: this.dbConfig.user,
      password: this.dbConfig.password,
      database: safeDbName,
      waitForConnections: true,
      connectionLimit: 10,
      timezone: 'Z'
    });

    await this.applySchema();

    const [[countRow]] = await this.pool.query('SELECT COUNT(*) AS cnt FROM users');
    if (Number(countRow.cnt) === 0) {
      await this.resetToSeed();
    }
  }

  async applySchema() {
    const rawSql = fs.readFileSync(SCHEMA_PATH, 'utf-8');
    const statements = rawSql
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    for (const stmt of statements) {
      await this.pool.query(stmt);
    }
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async resetToSeed() {
    const seed = createSeedData();
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      // Clear tables in reverse foreign-key dependency order
      await conn.query('DELETE FROM access_logs');
      await conn.query('DELETE FROM badge_room_access');
      await conn.query('DELETE FROM badges');
      await conn.query('DELETE FROM users');
      await conn.query('DELETE FROM server_rooms');
      await conn.query('DELETE FROM halls');
      await conn.query('DELETE FROM datacenters');
      await conn.query('DELETE FROM companies');

      for (const c of seed.companies) {
        await conn.query(
          'INSERT INTO companies (id, name, vat_number, contact_email, created_at) VALUES (?, ?, ?, ?, ?)',
          [c.id, c.name, c.vatNumber, c.contactEmail, toMysqlDateTime(c.createdAt)]
        );
      }

      for (const dc of seed.datacenters) {
        await conn.query(
          'INSERT INTO datacenters (id, code, name, location, created_at) VALUES (?, ?, ?, ?, ?)',
          [dc.id, dc.code, dc.name, dc.location, toMysqlDateTime(dc.createdAt)]
        );
      }

      for (const h of seed.halls) {
        await conn.query(
          'INSERT INTO halls (id, datacenter_id, name, floor, created_at) VALUES (?, ?, ?, ?, ?)',
          [h.id, h.datacenterId, h.name, h.floor, toMysqlDateTime(h.createdAt)]
        );
      }

      for (const r of seed.serverRooms) {
        await conn.query(
          'INSERT INTO server_rooms (id, hall_id, company_id, name, rack_count, security_level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [r.id, r.hallId, r.companyId, r.name, r.rackCount, r.securityLevel, toMysqlDateTime(r.createdAt)]
        );
      }

      for (const u of seed.users) {
        await conn.query(
          'INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            u.id,
            u.email,
            u.passwordHash,
            u.role,
            u.firstName,
            u.lastName,
            u.phone,
            u.companyId,
            toMysqlDateTime(u.createdAt),
            toMysqlDateTime(u.updatedAt)
          ]
        );
      }

      for (const b of seed.badges) {
        await conn.query(
          'INSERT INTO badges (id, user_id, company_id, badge_code, badge_type, status, valid_from, valid_until, notes, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            b.id,
            b.userId,
            b.companyId,
            b.badgeCode,
            b.badgeType,
            b.status,
            toMysqlDateTime(b.validFrom),
            toMysqlDateTime(b.validUntil),
            b.notes,
            b.createdBy,
            toMysqlDateTime(b.createdAt),
            toMysqlDateTime(b.updatedAt)
          ]
        );
      }

      for (const a of seed.badgeRoomAccess) {
        await conn.query(
          'INSERT INTO badge_room_access (badge_id, room_id, granted_by, granted_at) VALUES (?, ?, ?, ?)',
          [a.badgeId, a.roomId, a.grantedBy, toMysqlDateTime(a.grantedAt)]
        );
      }

      for (const l of seed.accessLogs) {
        await conn.query(
          'INSERT INTO access_logs (id, badge_code, badge_id, badge_owner_name, room_id, room_name, hall_name, datacenter_name, company_id, granted, reason, scanned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            l.id,
            l.badgeCode,
            l.badgeId,
            l.badgeOwnerName,
            l.roomId,
            l.roomName,
            l.hallName,
            l.datacenterName,
            l.companyId,
            l.granted ? 1 : 0,
            l.reason,
            toMysqlDateTime(l.scannedAt)
          ]
        );
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  }

  // --- Row mapping helpers ---

  mapUserRow(row, { includePasswordHash = false } = {}) {
    if (!row) return null;
    const mapped = {
      id: row.id,
      email: row.email,
      role: row.role,
      firstName: row.first_name,
      lastName: row.last_name,
      phone: row.phone,
      companyId: row.company_id,
      companyName: row.company_name ?? null,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    };
    if (includePasswordHash) {
      mapped.passwordHash = row.password_hash;
    }
    return mapped;
  }

  mapCompanyRow(row) {
    if (!row) return null;
    const comp = {
      id: row.id,
      name: row.name,
      vatNumber: row.vat_number,
      contactEmail: row.contact_email,
      createdAt: toIso(row.created_at)
    };
    if (row.room_count !== undefined) comp.roomCount = Number(row.room_count);
    if (row.client_count !== undefined) comp.clientCount = Number(row.client_count);
    if (row.badge_owner_count !== undefined) comp.badgeOwnerCount = Number(row.badge_owner_count);
    return comp;
  }

  mapRoomRow(row) {
    if (!row) return null;
    return {
      id: row.id,
      hallId: row.hall_id,
      companyId: row.company_id,
      name: row.name,
      rackCount: Number(row.rack_count),
      securityLevel: row.security_level,
      createdAt: toIso(row.created_at),
      hallName: row.hall_name ?? null,
      floor: row.floor ?? null,
      datacenterId: row.datacenter_id ?? null,
      datacenterCode: row.datacenter_code ?? null,
      datacenterName: row.datacenter_name ?? null,
      companyName: row.company_name ?? null
    };
  }

  mapBadgeRow(row) {
    if (!row) return null;
    const badge = {
      id: row.id,
      userId: row.user_id,
      companyId: row.company_id,
      badgeCode: row.badge_code,
      badgeType: row.badge_type,
      status: row.status,
      validFrom: toIso(row.valid_from),
      validUntil: toIso(row.valid_until),
      notes: row.notes || '',
      createdBy: row.created_by,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    };
    badge.effectiveStatus = computeEffectiveBadgeStatus(badge);
    return badge;
  }

  // --- Users & Auth ---

  async findUserById(id, options = {}) {
    const [rows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ?
       LIMIT 1`,
      [id]
    );
    return this.mapUserRow(rows[0], options);
  }

  async findUserByEmail(email, options = {}) {
    const [rows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE LOWER(u.email) = LOWER(?)
       LIMIT 1`,
      [email]
    );
    return this.mapUserRow(rows[0], options);
  }

  async isEmailTaken(email, excludeUserId = null) {
    const [rows] = excludeUserId
      ? await this.pool.query(
          'SELECT id FROM users WHERE LOWER(email) = LOWER(?) AND id <> ? LIMIT 1',
          [email, excludeUserId]
        )
      : await this.pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1', [email]);
    return rows.length > 0;
  }

  async listUsers({ role } = {}) {
    const params = [];
    let sql = `SELECT u.*, c.name AS company_name
               FROM users u
               LEFT JOIN companies c ON c.id = u.company_id`;
    if (role) {
      sql += ' WHERE u.role = ?';
      params.push(role);
    }
    sql += ' ORDER BY u.created_at ASC';
    const [rows] = await this.pool.query(sql, params);
    return rows.map((r) => this.mapUserRow(r));
  }

  async createUser(user) {
    await this.pool.query(
      `INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        user.id,
        user.email,
        user.passwordHash,
        user.role,
        user.firstName,
        user.lastName,
        user.phone || '',
        user.companyId || null,
        toMysqlDateTime(user.createdAt),
        toMysqlDateTime(user.updatedAt)
      ]
    );
    return this.findUserById(user.id);
  }

  async updateUserProfile(id, fields) {
    const updates = ['first_name = ?', 'last_name = ?', 'phone = ?', 'email = ?', 'updated_at = ?'];
    const params = [
      fields.firstName,
      fields.lastName,
      fields.phone || '',
      fields.email,
      toMysqlDateTime(fields.updatedAt)
    ];
    if (fields.passwordHash) {
      updates.push('password_hash = ?');
      params.push(fields.passwordHash);
    }
    params.push(id);
    await this.pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    return this.findUserById(id);
  }

  async deleteUser(id) {
    await this.pool.query('DELETE FROM users WHERE id = ?', [id]);
  }

  // --- Companies ---

  async listCompanies({ companyId } = {}) {
    const params = [];
    let where = '';
    if (companyId) {
      where = 'WHERE c.id = ?';
      params.push(companyId);
    }
    const [rows] = await this.pool.query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM server_rooms sr WHERE sr.company_id = c.id) AS room_count,
              (SELECT COUNT(*) FROM users u1 WHERE u1.company_id = c.id AND u1.role = 'client') AS client_count,
              (SELECT COUNT(*) FROM users u2 WHERE u2.company_id = c.id AND u2.role = 'badgeowner') AS badge_owner_count
       FROM companies c
       ${where}
       ORDER BY c.name ASC`,
      params
    );
    return rows.map((r) => this.mapCompanyRow(r));
  }

  async findCompanyById(id) {
    const [rows] = await this.pool.query('SELECT * FROM companies WHERE id = ? LIMIT 1', [id]);
    return this.mapCompanyRow(rows[0]);
  }

  async findCompanyByName(name, excludeId = null) {
    const [rows] = excludeId
      ? await this.pool.query(
          'SELECT * FROM companies WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1',
          [name, excludeId]
        )
      : await this.pool.query('SELECT * FROM companies WHERE LOWER(name) = LOWER(?) LIMIT 1', [name]);
    return this.mapCompanyRow(rows[0]);
  }

  async createCompany(company) {
    await this.pool.query(
      'INSERT INTO companies (id, name, vat_number, contact_email, created_at) VALUES (?, ?, ?, ?, ?)',
      [company.id, company.name, company.vatNumber || '', company.contactEmail, toMysqlDateTime(company.createdAt)]
    );
    return this.findCompanyById(company.id);
  }

  async updateCompany(id, fields) {
    await this.pool.query(
      'UPDATE companies SET name = ?, vat_number = ?, contact_email = ? WHERE id = ?',
      [fields.name, fields.vatNumber || '', fields.contactEmail, id]
    );
    return this.findCompanyById(id);
  }

  async companyHasDependencies(id) {
    const [[roomRow]] = await this.pool.query(
      'SELECT COUNT(*) AS cnt FROM server_rooms WHERE company_id = ?',
      [id]
    );
    const [[userRow]] = await this.pool.query(
      'SELECT COUNT(*) AS cnt FROM users WHERE company_id = ?',
      [id]
    );
    return Number(roomRow.cnt) > 0 || Number(userRow.cnt) > 0;
  }

  async deleteCompany(id) {
    await this.pool.query('DELETE FROM companies WHERE id = ?', [id]);
  }

  // --- Infrastructure (Datacenters -> Halls -> Server Rooms) ---

  async getInfrastructureTree({ companyId } = {}) {
    const [dcs] = await this.pool.query('SELECT * FROM datacenters ORDER BY code ASC');
    const [halls] = await this.pool.query('SELECT * FROM halls ORDER BY name ASC');
    const rooms = await this.listRooms({ companyId });

    return dcs.map((dc) => ({
      id: dc.id,
      code: dc.code,
      name: dc.name,
      location: dc.location,
      createdAt: toIso(dc.created_at),
      halls: halls
        .filter((h) => h.datacenter_id === dc.id)
        .map((h) => ({
          id: h.id,
          datacenterId: h.datacenter_id,
          name: h.name,
          floor: h.floor,
          createdAt: toIso(h.created_at),
          rooms: rooms.filter((r) => r.hallId === h.id)
        }))
    }));
  }

  async findDatacenterById(id) {
    const [rows] = await this.pool.query('SELECT * FROM datacenters WHERE id = ? LIMIT 1', [id]);
    if (!rows[0]) return null;
    const dc = rows[0];
    return {
      id: dc.id,
      code: dc.code,
      name: dc.name,
      location: dc.location,
      createdAt: toIso(dc.created_at)
    };
  }

  async findDatacenterByCode(code) {
    const [rows] = await this.pool.query('SELECT * FROM datacenters WHERE UPPER(code) = UPPER(?) LIMIT 1', [code]);
    return rows[0] || null;
  }

  async createDatacenter(dc) {
    await this.pool.query(
      'INSERT INTO datacenters (id, code, name, location, created_at) VALUES (?, ?, ?, ?, ?)',
      [dc.id, dc.code, dc.name, dc.location, toMysqlDateTime(dc.createdAt)]
    );
    return this.findDatacenterById(dc.id);
  }

  async datacenterHasHalls(id) {
    const [[row]] = await this.pool.query('SELECT COUNT(*) AS cnt FROM halls WHERE datacenter_id = ?', [id]);
    return Number(row.cnt) > 0;
  }

  async deleteDatacenter(id) {
    await this.pool.query('DELETE FROM datacenters WHERE id = ?', [id]);
  }

  async findHallById(id) {
    const [rows] = await this.pool.query('SELECT * FROM halls WHERE id = ? LIMIT 1', [id]);
    if (!rows[0]) return null;
    const h = rows[0];
    return {
      id: h.id,
      datacenterId: h.datacenter_id,
      name: h.name,
      floor: h.floor,
      createdAt: toIso(h.created_at)
    };
  }

  async hallExistsInDatacenter(datacenterId, name) {
    const [rows] = await this.pool.query(
      'SELECT id FROM halls WHERE datacenter_id = ? AND LOWER(name) = LOWER(?) LIMIT 1',
      [datacenterId, name]
    );
    return rows.length > 0;
  }

  async createHall(hall) {
    await this.pool.query(
      'INSERT INTO halls (id, datacenter_id, name, floor, created_at) VALUES (?, ?, ?, ?, ?)',
      [hall.id, hall.datacenterId, hall.name, hall.floor, toMysqlDateTime(hall.createdAt)]
    );
    return this.findHallById(hall.id);
  }

  async hallHasRooms(id) {
    const [[row]] = await this.pool.query('SELECT COUNT(*) AS cnt FROM server_rooms WHERE hall_id = ?', [id]);
    return Number(row.cnt) > 0;
  }

  async deleteHall(id) {
    await this.pool.query('DELETE FROM halls WHERE id = ?', [id]);
  }

  async listRooms({ companyId } = {}) {
    const params = [];
    let where = '';
    if (companyId) {
      where = 'WHERE sr.company_id = ?';
      params.push(companyId);
    }
    const [rows] = await this.pool.query(
      `SELECT sr.*,
              h.name AS hall_name,
              h.floor AS floor,
              dc.id AS datacenter_id,
              dc.code AS datacenter_code,
              dc.name AS datacenter_name,
              c.name AS company_name
       FROM server_rooms sr
       JOIN halls h ON h.id = sr.hall_id
       JOIN datacenters dc ON dc.id = h.datacenter_id
       JOIN companies c ON c.id = sr.company_id
       ${where}
       ORDER BY dc.code ASC, h.name ASC, sr.name ASC`,
      params
    );
    return rows.map((r) => this.mapRoomRow(r));
  }

  async findRoomById(id) {
    const [rows] = await this.pool.query(
      `SELECT sr.*,
              h.name AS hall_name,
              h.floor AS floor,
              dc.id AS datacenter_id,
              dc.code AS datacenter_code,
              dc.name AS datacenter_name,
              c.name AS company_name
       FROM server_rooms sr
       JOIN halls h ON h.id = sr.hall_id
       JOIN datacenters dc ON dc.id = h.datacenter_id
       JOIN companies c ON c.id = sr.company_id
       WHERE sr.id = ?
       LIMIT 1`,
      [id]
    );
    return this.mapRoomRow(rows[0]);
  }

  async createRoom(room) {
    await this.pool.query(
      'INSERT INTO server_rooms (id, hall_id, company_id, name, rack_count, security_level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        room.id,
        room.hallId,
        room.companyId,
        room.name,
        room.rackCount,
        room.securityLevel,
        toMysqlDateTime(room.createdAt)
      ]
    );
    return this.findRoomById(room.id);
  }

  async updateRoom(id, fields, { clearAccessIfCompanyChanged = false } = {}) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      if (clearAccessIfCompanyChanged) {
        await conn.query('DELETE FROM badge_room_access WHERE room_id = ?', [id]);
      }
      await conn.query(
        'UPDATE server_rooms SET hall_id = ?, company_id = ?, name = ?, rack_count = ?, security_level = ? WHERE id = ?',
        [fields.hallId, fields.companyId, fields.name, fields.rackCount, fields.securityLevel, id]
      );
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return this.findRoomById(id);
  }

  async deleteRoom(id) {
    await this.pool.query('DELETE FROM server_rooms WHERE id = ?', [id]);
  }

  // --- Clients ---

  async listClients({ companyId } = {}) {
    const params = [];
    let extraWhere = '';
    if (companyId) {
      extraWhere = 'AND u.company_id = ?';
      params.push(companyId);
    }
    const [rows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.role = 'client' ${extraWhere}
       ORDER BY u.first_name ASC, u.last_name ASC`,
      params
    );
    return rows.map((r) => this.mapUserRow(r));
  }

  async findClientById(id) {
    const [rows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ? AND u.role = 'client'
       LIMIT 1`,
      [id]
    );
    return this.mapUserRow(rows[0]);
  }

  async updateClient(id, fields) {
    const updates = ['email = ?', 'first_name = ?', 'last_name = ?', 'phone = ?', 'company_id = ?', 'updated_at = ?'];
    const params = [
      fields.email,
      fields.firstName,
      fields.lastName,
      fields.phone || '',
      fields.companyId,
      toMysqlDateTime(fields.updatedAt)
    ];
    if (fields.passwordHash) {
      updates.push('password_hash = ?');
      params.push(fields.passwordHash);
    }
    params.push(id);
    await this.pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ? AND role = 'client'`, params);
    return this.findClientById(id);
  }

  // --- Badgeowners & Badges ---

  async buildEnrichedBadgeOwners(userRows) {
    if (userRows.length === 0) return [];
    const userIds = userRows.map((u) => u.id);

    const [badgeRows] = await this.pool.query(
      `SELECT * FROM badges WHERE user_id IN (${userIds.map(() => '?').join(',')})`,
      userIds
    );
    const badgeIds = badgeRows.map((b) => b.id);

    let accessRows = [];
    if (badgeIds.length > 0) {
      const [rows] = await this.pool.query(
        `SELECT bra.badge_id,
                sr.*,
                h.name AS hall_name,
                h.floor AS floor,
                dc.id AS datacenter_id,
                dc.code AS datacenter_code,
                dc.name AS datacenter_name,
                c.name AS company_name
         FROM badge_room_access bra
         JOIN server_rooms sr ON sr.id = bra.room_id
         JOIN halls h ON h.id = sr.hall_id
         JOIN datacenters dc ON dc.id = h.datacenter_id
         JOIN companies c ON c.id = sr.company_id
         WHERE bra.badge_id IN (${badgeIds.map(() => '?').join(',')})
         ORDER BY dc.code ASC, h.name ASC, sr.name ASC`,
        badgeIds
      );
      accessRows = rows;
    }

    return userRows.map((u) => {
      const badgeRow = badgeRows.find((b) => b.user_id === u.id) || null;
      const badge = this.mapBadgeRow(badgeRow);
      const rooms = badge
        ? accessRows.filter((a) => a.badge_id === badge.id).map((r) => this.mapRoomRow(r))
        : [];
      return {
        id: u.id,
        email: u.email,
        firstName: u.first_name,
        lastName: u.last_name,
        fullName: `${u.first_name} ${u.last_name}`.trim(),
        phone: u.phone,
        role: u.role,
        companyId: u.company_id,
        companyName: u.company_name ?? null,
        createdAt: toIso(u.created_at),
        updatedAt: toIso(u.updated_at),
        badge,
        roomIds: rooms.map((r) => r.id),
        rooms
      };
    });
  }

  async listBadgeOwners({ companyId, status, badgeType, search } = {}) {
    const params = [];
    let extraWhere = '';
    if (companyId) {
      extraWhere = 'AND u.company_id = ?';
      params.push(companyId);
    }

    const [userRows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.role = 'badgeowner' ${extraWhere}
       ORDER BY u.first_name ASC, u.last_name ASC`,
      params
    );

    let enriched = await this.buildEnrichedBadgeOwners(userRows);

    if (status) {
      enriched = enriched.filter((b) => b.badge?.effectiveStatus === status);
    }
    if (badgeType) {
      enriched = enriched.filter((b) => b.badge?.badgeType === badgeType);
    }
    if (search) {
      const q = String(search).trim().toLowerCase();
      enriched = enriched.filter(
        (b) =>
          b.fullName.toLowerCase().includes(q) ||
          b.email.toLowerCase().includes(q) ||
          (b.badge?.badgeCode || '').toLowerCase().includes(q) ||
          (b.companyName || '').toLowerCase().includes(q)
      );
    }

    return enriched;
  }

  async findBadgeOwnerById(id) {
    const [rows] = await this.pool.query(
      `SELECT u.*, c.name AS company_name
       FROM users u
       LEFT JOIN companies c ON c.id = u.company_id
       WHERE u.id = ? AND u.role = 'badgeowner'
       LIMIT 1`,
      [id]
    );
    if (!rows[0]) return null;
    const enriched = await this.buildEnrichedBadgeOwners([rows[0]]);
    return enriched[0] || null;
  }

  async findBadgeByCode(badgeCode) {
    const [rows] = await this.pool.query(
      'SELECT * FROM badges WHERE UPPER(badge_code) = UPPER(?) LIMIT 1',
      [badgeCode]
    );
    return this.mapBadgeRow(rows[0]);
  }

  async generateNextBadgeCode() {
    const year = new Date().getFullYear();
    const prefix = `BDG-${year}-`;
    const [rows] = await this.pool.query(
      'SELECT badge_code FROM badges WHERE badge_code LIKE ?',
      [`${prefix}%`]
    );
    let maxSeq = 0;
    for (const row of rows) {
      const parsed = Number.parseInt(row.badge_code.slice(prefix.length), 10);
      if (!Number.isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
  }

  async createBadgeOwner({ user, badge, roomIds, grantedBy }) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query(
        `INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company_id, created_at, updated_at)
         VALUES (?, ?, ?, 'badgeowner', ?, ?, ?, ?, ?, ?)`,
        [
          user.id,
          user.email,
          user.passwordHash,
          user.firstName,
          user.lastName,
          user.phone || '',
          user.companyId,
          toMysqlDateTime(user.createdAt),
          toMysqlDateTime(user.updatedAt)
        ]
      );
      await conn.query(
        `INSERT INTO badges (id, user_id, company_id, badge_code, badge_type, status, valid_from, valid_until, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          badge.id,
          user.id,
          badge.companyId,
          badge.badgeCode,
          badge.badgeType,
          badge.status,
          toMysqlDateTime(badge.validFrom),
          toMysqlDateTime(badge.validUntil),
          badge.notes || '',
          badge.createdBy,
          toMysqlDateTime(badge.createdAt),
          toMysqlDateTime(badge.updatedAt)
        ]
      );
      for (const roomId of roomIds) {
        await conn.query(
          'INSERT INTO badge_room_access (badge_id, room_id, granted_by, granted_at) VALUES (?, ?, ?, ?)',
          [badge.id, roomId, grantedBy, toMysqlDateTime(user.createdAt)]
        );
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return this.findBadgeOwnerById(user.id);
  }

  async updateBadgeOwner({ userId, badgeId, userFields, badgeFields, nextRoomIds, grantedBy }) {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();

      const uUpdates = ['email = ?', 'first_name = ?', 'last_name = ?', 'phone = ?', 'company_id = ?', 'updated_at = ?'];
      const uParams = [
        userFields.email,
        userFields.firstName,
        userFields.lastName,
        userFields.phone || '',
        userFields.companyId,
        toMysqlDateTime(userFields.updatedAt)
      ];
      if (userFields.passwordHash) {
        uUpdates.push('password_hash = ?');
        uParams.push(userFields.passwordHash);
      }
      uParams.push(userId);
      await conn.query(`UPDATE users SET ${uUpdates.join(', ')} WHERE id = ?`, uParams);

      await conn.query(
        `UPDATE badges
         SET company_id = ?, badge_type = ?, status = ?, valid_from = ?, valid_until = ?, notes = ?, updated_at = ?
         WHERE id = ?`,
        [
          badgeFields.companyId,
          badgeFields.badgeType,
          badgeFields.status,
          toMysqlDateTime(badgeFields.validFrom),
          toMysqlDateTime(badgeFields.validUntil),
          badgeFields.notes || '',
          toMysqlDateTime(badgeFields.updatedAt),
          badgeId
        ]
      );

      if (nextRoomIds !== null) {
        await conn.query('DELETE FROM badge_room_access WHERE badge_id = ?', [badgeId]);
        for (const roomId of nextRoomIds) {
          await conn.query(
            'INSERT INTO badge_room_access (badge_id, room_id, granted_by, granted_at) VALUES (?, ?, ?, ?)',
            [badgeId, roomId, grantedBy, toMysqlDateTime(badgeFields.updatedAt)]
          );
        }
      }

      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return this.findBadgeOwnerById(userId);
  }

  async updateBadgeStatus(userId, status) {
    await this.pool.query(
      'UPDATE badges SET status = ?, updated_at = ? WHERE user_id = ?',
      [status, toMysqlDateTime(new Date()), userId]
    );
    return this.findBadgeOwnerById(userId);
  }

  // --- Scanner & Access Logs ---

  async hasBadgeRoomAccess(badgeId, roomId) {
    const [rows] = await this.pool.query(
      'SELECT 1 FROM badge_room_access WHERE badge_id = ? AND room_id = ? LIMIT 1',
      [badgeId, roomId]
    );
    return rows.length > 0;
  }

  async listAuthorizedBadgesForRoom(room) {
    const [rows] = await this.pool.query(
      `SELECT b.*, u.id AS owner_id, u.first_name, u.last_name, u.email
       FROM badge_room_access bra
       JOIN badges b ON b.id = bra.badge_id
       JOIN users u ON u.id = b.user_id
       WHERE bra.room_id = ? AND b.company_id = ?
       ORDER BY b.badge_code ASC`,
      [room.id, room.companyId]
    );

    return rows
      .map((r) => {
        const badge = this.mapBadgeRow(r);
        if (badge.effectiveStatus !== 'active') return null;
        return {
          badgeId: badge.id,
          badgeCode: badge.badgeCode,
          badgeType: badge.badgeType,
          validFrom: badge.validFrom,
          validUntil: badge.validUntil,
          ownerId: r.owner_id,
          ownerName: `${r.first_name} ${r.last_name}`.trim(),
          ownerEmail: r.email
        };
      })
      .filter(Boolean);
  }

  async insertAccessLog(entry) {
    await this.pool.query(
      `INSERT INTO access_logs (id, badge_code, badge_id, badge_owner_name, room_id, room_name, hall_name, datacenter_name, company_id, granted, reason, scanned_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.badgeCode,
        entry.badgeId || null,
        entry.badgeOwnerName,
        entry.roomId,
        entry.roomName,
        entry.hallName,
        entry.datacenterName,
        entry.companyId || null,
        entry.granted ? 1 : 0,
        entry.reason,
        toMysqlDateTime(entry.scannedAt)
      ]
    );
  }

  async listAccessLogs({ companyId, badgeId, limit } = {}) {
    const params = [];
    const conditions = [];
    if (companyId) {
      conditions.push('company_id = ?');
      params.push(companyId);
    }
    if (badgeId) {
      conditions.push('badge_id = ?');
      params.push(badgeId);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    let sql = `SELECT * FROM access_logs ${where} ORDER BY scanned_at DESC`;
    if (Number.isFinite(limit) && limit > 0) {
      sql += ' LIMIT ?';
      params.push(limit);
    }

    const [rows] = await this.pool.query(sql, params);
    return rows.map((r) => ({
      id: r.id,
      badgeCode: r.badge_code,
      badgeId: r.badge_id,
      badgeOwnerName: r.badge_owner_name,
      roomId: r.room_id,
      roomName: r.room_name,
      hallName: r.hall_name,
      datacenterName: r.datacenter_name,
      companyId: r.company_id,
      granted: Boolean(r.granted),
      reason: r.reason,
      scannedAt: toIso(r.scanned_at)
    }));
  }
}

export function createDatabase(dbConfig = {}) {
  return new MysqlDatabase(dbConfig);
}
