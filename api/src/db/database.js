import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeEffectiveBadgeStatus, createSeedData } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DB_PATH = path.resolve(__dirname, '../../data/database.json');

/**
 * Lightweight JSON-persisted relational store with atomic file writes.
 * Allows running the entire stack with zero external DB server installation.
 */
export class JsonDatabase {
  constructor(dbPath = process.env.DB_PATH || DEFAULT_DB_PATH) {
    this.dbPath = dbPath;
    this.data = this.loadOrSeed();
  }

  loadOrSeed() {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (!fs.existsSync(this.dbPath)) {
      const seed = createSeedData();
      this.writeAtomic(seed);
      return seed;
    }

    const raw = fs.readFileSync(this.dbPath, 'utf-8');
    return JSON.parse(raw);
  }

  writeAtomic(payload = this.data) {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.dbPath}.${process.pid}.tmp.json`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  save() {
    this.writeAtomic(this.data);
  }

  resetToSeed() {
    this.data = createSeedData();
    this.save();
    return this.data;
  }

  get state() {
    return this.data;
  }

  sanitizeUser(user) {
    if (!user) return null;
    const { passwordHash, ...safe } = user;
    const company = safe.companyId
      ? this.data.companies.find((c) => c.id === safe.companyId) || null
      : null;
    return {
      ...safe,
      companyName: company ? company.name : null
    };
  }

  enrichRoom(room) {
    if (!room) return null;
    const hall = this.data.halls.find((h) => h.id === room.hallId) || null;
    const datacenter = hall
      ? this.data.datacenters.find((dc) => dc.id === hall.datacenterId) || null
      : null;
    const company = this.data.companies.find((c) => c.id === room.companyId) || null;

    return {
      ...room,
      hallName: hall ? hall.name : null,
      floor: hall ? hall.floor : null,
      datacenterId: datacenter ? datacenter.id : null,
      datacenterCode: datacenter ? datacenter.code : null,
      datacenterName: datacenter ? datacenter.name : null,
      companyName: company ? company.name : null
    };
  }

  enrichBadgeOwner(user) {
    if (!user || user.role !== 'badgeowner') return null;
    const badge = this.data.badges.find((b) => b.userId === user.id) || null;
    const company = this.data.companies.find((c) => c.id === user.companyId) || null;

    const assignedRoomIds = badge
      ? this.data.badgeRoomAccess
          .filter((access) => access.badgeId === badge.id)
          .map((access) => access.roomId)
      : [];

    const rooms = assignedRoomIds
      .map((roomId) => this.data.serverRooms.find((r) => r.id === roomId))
      .filter(Boolean)
      .map((room) => this.enrichRoom(room));

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: `${user.firstName} ${user.lastName}`.trim(),
      phone: user.phone,
      role: user.role,
      companyId: user.companyId,
      companyName: company ? company.name : null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      badge: badge
        ? {
            ...badge,
            effectiveStatus: computeEffectiveBadgeStatus(badge)
          }
        : null,
      roomIds: assignedRoomIds,
      rooms
    };
  }

  generateNextBadgeCode() {
    const year = new Date().getFullYear();
    const prefix = `BDG-${year}-`;
    let maxSeq = 0;
    for (const badge of this.data.badges) {
      if (badge.badgeCode && badge.badgeCode.startsWith(prefix)) {
        const parsed = Number.parseInt(badge.badgeCode.slice(prefix.length), 10);
        if (!Number.isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    }
    return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
  }
}

export function createDatabase(dbPath) {
  return new JsonDatabase(dbPath);
}
