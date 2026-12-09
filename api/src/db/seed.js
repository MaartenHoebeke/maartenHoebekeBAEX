import bcrypt from 'bcryptjs';

/**
 * Computes the effective runtime status of a badge taking both manual status
 * ('active' | 'suspended' | 'revoked') and validity window into account.
 * Physical entry point scanners and UI status pills rely on this single source of truth.
 */
export function computeEffectiveBadgeStatus(badge, now = new Date()) {
  if (!badge) return 'revoked';
  if (badge.status === 'revoked') return 'revoked';
  if (badge.status === 'suspended') return 'suspended';

  if (badge.validFrom) {
    const from = new Date(badge.validFrom);
    if (!Number.isNaN(from.getTime()) && now < from) {
      return 'not_yet_valid';
    }
  }

  if (badge.badgeType === 'temporary' && badge.validUntil) {
    const until = new Date(badge.validUntil);
    if (!Number.isNaN(until.getTime()) && now > until) {
      return 'expired';
    }
  }

  return 'active';
}

/**
 * Generates deterministic initial seed data demonstrating all business rules:
 * - Multiple companies (CloudNova NV, FinSecure BV)
 * - Multiple clients per company (CloudNova has 2 clients)
 * - Server rooms per company spread across multiple halls and multiple datacenters
 * - Badgeowners with permanent, temporary, active, expired, and suspended badges
 * - Granular room access (badgeowners do NOT automatically have access to all rooms of their employer)
 */
export function createSeedData() {
  const now = new Date();
  const daysAgo = (days) => new Date(now.getTime() - days * 86400000).toISOString();
  const daysFromNow = (days) => new Date(now.getTime() + days * 86400000).toISOString();

  // Pre-hash demo passwords synchronously once during seed creation.
  const hash = (plain) => bcrypt.hashSync(plain, 10);

  const companies = [
    {
      id: 'comp-cloudnova',
      name: 'CloudNova NV',
      vatNumber: 'BE0842.910.112',
      contactEmail: 'infra@cloudnova.be',
      createdAt: daysAgo(90)
    },
    {
      id: 'comp-finsecure',
      name: 'FinSecure BV',
      vatNumber: 'BE0719.442.801',
      contactEmail: 'ops@finsecure.be',
      createdAt: daysAgo(75)
    }
  ];

  const datacenters = [
    {
      id: 'dc-bru-01',
      code: 'DC-BRU-01',
      name: 'Brussel Campus North',
      location: 'Brussel, België',
      createdAt: daysAgo(180)
    },
    {
      id: 'dc-ant-02',
      code: 'DC-ANT-02',
      name: 'Antwerpen Port Hub',
      location: 'Antwerpen, België',
      createdAt: daysAgo(150)
    }
  ];

  const halls = [
    { id: 'hall-bru-a', datacenterId: 'dc-bru-01', name: 'Zaal A', floor: 'Verdieping 1', createdAt: daysAgo(180) },
    { id: 'hall-bru-b', datacenterId: 'dc-bru-01', name: 'Zaal B', floor: 'Verdieping 2', createdAt: daysAgo(180) },
    { id: 'hall-ant-c', datacenterId: 'dc-ant-02', name: 'Zaal C', floor: 'Gelijkvloers', createdAt: daysAgo(150) },
    { id: 'hall-ant-d', datacenterId: 'dc-ant-02', name: 'Zaal D', floor: 'Verdieping 1', createdAt: daysAgo(150) }
  ];

  // Each company has server rooms across multiple halls and both datacenters.
  const serverRooms = [
    {
      id: 'room-cn-bru-a1',
      hallId: 'hall-bru-a',
      companyId: 'comp-cloudnova',
      name: 'CloudNova Core Rack A1',
      rackCount: 24,
      securityLevel: 'high',
      createdAt: daysAgo(90)
    },
    {
      id: 'room-cn-bru-b1',
      hallId: 'hall-bru-b',
      companyId: 'comp-cloudnova',
      name: 'CloudNova Storage Cage B1',
      rackCount: 16,
      securityLevel: 'critical',
      createdAt: daysAgo(85)
    },
    {
      id: 'room-cn-ant-c1',
      hallId: 'hall-ant-c',
      companyId: 'comp-cloudnova',
      name: 'CloudNova Edge Pod C1',
      rackCount: 12,
      securityLevel: 'standard',
      createdAt: daysAgo(70)
    },
    {
      id: 'room-fs-bru-b2',
      hallId: 'hall-bru-b',
      companyId: 'comp-finsecure',
      name: 'FinSecure Vault B2',
      rackCount: 18,
      securityLevel: 'critical',
      createdAt: daysAgo(75)
    },
    {
      id: 'room-fs-ant-c2',
      hallId: 'hall-ant-c',
      companyId: 'comp-finsecure',
      name: 'FinSecure Clearing C2',
      rackCount: 14,
      securityLevel: 'high',
      createdAt: daysAgo(65)
    },
    {
      id: 'room-fs-ant-d1',
      hallId: 'hall-ant-d',
      companyId: 'comp-finsecure',
      name: 'FinSecure Backup Suite D1',
      rackCount: 10,
      securityLevel: 'standard',
      createdAt: daysAgo(60)
    }
  ];

  const users = [
    {
      id: 'usr-superadmin',
      email: 'superadmin@datacenter.be',
      passwordHash: hash('SuperAdmin123!'),
      role: 'superadmin',
      firstName: 'Alex',
      lastName: 'De Smet',
      phone: '+32 2 555 01 00',
      companyId: null,
      createdAt: daysAgo(180),
      updatedAt: daysAgo(180)
    },
    {
      id: 'usr-noc',
      email: 'noc@datacenter.be',
      passwordHash: hash('NocAdmin123!'),
      role: 'noc_admin',
      firstName: 'Nadia',
      lastName: 'Claessens',
      phone: '+32 2 555 01 10',
      companyId: null,
      createdAt: daysAgo(140),
      updatedAt: daysAgo(140)
    },
    {
      id: 'usr-security',
      email: 'security@datacenter.be',
      passwordHash: hash('Security123!'),
      role: 'security',
      firstName: 'Pieter',
      lastName: 'Willems',
      phone: '+32 2 555 01 20',
      companyId: null,
      createdAt: daysAgo(130),
      updatedAt: daysAgo(130)
    },
    // Multiple clients under the same company (CloudNova NV)
    {
      id: 'usr-client-cn-1',
      email: 'client@cloudnova.be',
      passwordHash: hash('Client123!'),
      role: 'client',
      firstName: 'Lotte',
      lastName: 'Vandenberghe',
      phone: '+32 2 555 02 01',
      companyId: 'comp-cloudnova',
      createdAt: daysAgo(85),
      updatedAt: daysAgo(85)
    },
    {
      id: 'usr-client-cn-2',
      email: 'client2@cloudnova.be',
      passwordHash: hash('Client123!'),
      role: 'client',
      firstName: 'Bram',
      lastName: 'Goossens',
      phone: '+32 2 555 02 02',
      companyId: 'comp-cloudnova',
      createdAt: daysAgo(60),
      updatedAt: daysAgo(60)
    },
    {
      id: 'usr-client-fs-1',
      email: 'client@finsecure.be',
      passwordHash: hash('Client123!'),
      role: 'client',
      firstName: 'Sofie',
      lastName: 'Martens',
      phone: '+32 3 555 03 01',
      companyId: 'comp-finsecure',
      createdAt: daysAgo(70),
      updatedAt: daysAgo(70)
    },
    // Badgeowners
    {
      id: 'usr-bo-jan',
      email: 'jan.peeters@cloudnova.be',
      passwordHash: hash('Badge123!'),
      role: 'badgeowner',
      firstName: 'Jan',
      lastName: 'Peeters',
      phone: '+32 470 11 22 33',
      companyId: 'comp-cloudnova',
      createdAt: daysAgo(45),
      updatedAt: daysAgo(45)
    },
    {
      id: 'usr-bo-sara',
      email: 'sara.devries@cloudnova.be',
      passwordHash: hash('Badge123!'),
      role: 'badgeowner',
      firstName: 'Sara',
      lastName: 'De Vries',
      phone: '+32 470 22 33 44',
      companyId: 'comp-cloudnova',
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5)
    },
    {
      id: 'usr-bo-tom',
      email: 'tom.vermeulen@cloudnova.be',
      passwordHash: hash('Badge123!'),
      role: 'badgeowner',
      firstName: 'Tom',
      lastName: 'Vermeulen',
      phone: '+32 470 33 44 55',
      companyId: 'comp-cloudnova',
      createdAt: daysAgo(20),
      updatedAt: daysAgo(20)
    },
    {
      id: 'usr-bo-lisa',
      email: 'lisa.janssens@finsecure.be',
      passwordHash: hash('Badge123!'),
      role: 'badgeowner',
      firstName: 'Lisa',
      lastName: 'Janssens',
      phone: '+32 470 44 55 66',
      companyId: 'comp-finsecure',
      createdAt: daysAgo(35),
      updatedAt: daysAgo(35)
    },
    {
      id: 'usr-bo-koen',
      email: 'koen.maes@finsecure.be',
      passwordHash: hash('Badge123!'),
      role: 'badgeowner',
      firstName: 'Koen',
      lastName: 'Maes',
      phone: '+32 470 55 66 77',
      companyId: 'comp-finsecure',
      createdAt: daysAgo(30),
      updatedAt: daysAgo(10)
    }
  ];

  const badges = [
    {
      id: 'bdg-jan',
      userId: 'usr-bo-jan',
      companyId: 'comp-cloudnova',
      badgeCode: 'BDG-2026-0001',
      badgeType: 'permanent',
      status: 'active',
      validFrom: daysAgo(45),
      validUntil: null,
      notes: 'Senior system engineer (geen toegang tot Edge Pod C1)',
      createdBy: 'usr-client-cn-1',
      createdAt: daysAgo(45),
      updatedAt: daysAgo(45)
    },
    {
      id: 'bdg-sara',
      userId: 'usr-bo-sara',
      companyId: 'comp-cloudnova',
      badgeCode: 'BDG-2026-0002',
      badgeType: 'temporary',
      status: 'active',
      validFrom: daysAgo(2),
      validUntil: daysFromNow(14),
      notes: 'Externe netwerk-interventie Edge Pod C1',
      createdBy: 'usr-client-cn-2',
      createdAt: daysAgo(5),
      updatedAt: daysAgo(5)
    },
    {
      id: 'bdg-tom',
      userId: 'usr-bo-tom',
      companyId: 'comp-cloudnova',
      badgeCode: 'BDG-2026-0003',
      badgeType: 'temporary',
      status: 'active',
      validFrom: daysAgo(14),
      validUntil: daysAgo(1),
      notes: 'Tijdelijke audit-badge (verlopen)',
      createdBy: 'usr-client-cn-1',
      createdAt: daysAgo(20),
      updatedAt: daysAgo(20)
    },
    {
      id: 'bdg-lisa',
      userId: 'usr-bo-lisa',
      companyId: 'comp-finsecure',
      badgeCode: 'BDG-2026-0004',
      badgeType: 'permanent',
      status: 'active',
      validFrom: daysAgo(35),
      validUntil: null,
      notes: 'Lead Security Engineer FinSecure',
      createdBy: 'usr-client-fs-1',
      createdAt: daysAgo(35),
      updatedAt: daysAgo(35)
    },
    {
      id: 'bdg-koen',
      userId: 'usr-bo-koen',
      companyId: 'comp-finsecure',
      badgeCode: 'BDG-2026-0005',
      badgeType: 'permanent',
      status: 'suspended',
      validFrom: daysAgo(30),
      validUntil: null,
      notes: 'Tijdelijk geblokkeerd wegens verliesmelding',
      createdBy: 'usr-noc',
      createdAt: daysAgo(30),
      updatedAt: daysAgo(10)
    }
  ];

  // Explicit per-room permissions: no badgeowner automatically gets every room of their employer.
  const badgeRoomAccess = [
    { badgeId: 'bdg-jan', roomId: 'room-cn-bru-a1', grantedBy: 'usr-client-cn-1', grantedAt: daysAgo(45) },
    { badgeId: 'bdg-jan', roomId: 'room-cn-bru-b1', grantedBy: 'usr-client-cn-1', grantedAt: daysAgo(45) },
    { badgeId: 'bdg-sara', roomId: 'room-cn-ant-c1', grantedBy: 'usr-client-cn-2', grantedAt: daysAgo(5) },
    { badgeId: 'bdg-tom', roomId: 'room-cn-bru-a1', grantedBy: 'usr-client-cn-1', grantedAt: daysAgo(20) },
    { badgeId: 'bdg-lisa', roomId: 'room-fs-bru-b2', grantedBy: 'usr-client-fs-1', grantedAt: daysAgo(35) },
    { badgeId: 'bdg-lisa', roomId: 'room-fs-ant-c2', grantedBy: 'usr-client-fs-1', grantedAt: daysAgo(35) },
    { badgeId: 'bdg-koen', roomId: 'room-fs-ant-d1', grantedBy: 'usr-client-fs-1', grantedAt: daysAgo(30) }
  ];

  const accessLogs = [
    {
      id: 'log-1',
      badgeCode: 'BDG-2026-0001',
      badgeId: 'bdg-jan',
      badgeOwnerName: 'Jan Peeters',
      roomId: 'room-cn-bru-a1',
      roomName: 'CloudNova Core Rack A1',
      hallName: 'Zaal A',
      datacenterName: 'DC-BRU-01',
      companyId: 'comp-cloudnova',
      granted: true,
      reason: 'GRANTED',
      scannedAt: daysAgo(0.4)
    },
    {
      id: 'log-2',
      badgeCode: 'BDG-2026-0001',
      badgeId: 'bdg-jan',
      badgeOwnerName: 'Jan Peeters',
      roomId: 'room-cn-ant-c1',
      roomName: 'CloudNova Edge Pod C1',
      hallName: 'Zaal C',
      datacenterName: 'DC-ANT-02',
      companyId: 'comp-cloudnova',
      granted: false,
      reason: 'NO_ROOM_ACCESS',
      scannedAt: daysAgo(0.3)
    },
    {
      id: 'log-3',
      badgeCode: 'BDG-2026-0003',
      badgeId: 'bdg-tom',
      badgeOwnerName: 'Tom Vermeulen',
      roomId: 'room-cn-bru-a1',
      roomName: 'CloudNova Core Rack A1',
      hallName: 'Zaal A',
      datacenterName: 'DC-BRU-01',
      companyId: 'comp-cloudnova',
      granted: false,
      reason: 'BADGE_EXPIRED',
      scannedAt: daysAgo(0.2)
    },
    {
      id: 'log-4',
      badgeCode: 'BDG-2026-0005',
      badgeId: 'bdg-koen',
      badgeOwnerName: 'Koen Maes',
      roomId: 'room-fs-ant-d1',
      roomName: 'FinSecure Backup Suite D1',
      hallName: 'Zaal D',
      datacenterName: 'DC-ANT-02',
      companyId: 'comp-finsecure',
      granted: false,
      reason: 'BADGE_SUSPENDED',
      scannedAt: daysAgo(0.1)
    }
  ];

  return {
    companies,
    datacenters,
    halls,
    serverRooms,
    users,
    badges,
    badgeRoomAccess,
    accessLogs
  };
}
