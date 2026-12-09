import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../src/server.js';
import { config } from '../src/config.js';

describe('Datacenter Access Badge API & WebSocket Integration (MySQL)', () => {
  let ctx;
  let baseUrl;
  let wsUrl;
  const tokens = {};
  const testDbName = `${config.db.database}_test`;

  async function api(method, endpoint, { token, scannerKey, body } = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    if (scannerKey) headers['X-Scanner-Key'] = scannerKey;

    const res = await fetch(`${baseUrl}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  }

  async function login(email, password) {
    const res = await api('POST', '/api/auth/login', { body: { email, password } });
    assert.equal(res.status, 200, `Login failed for ${email}`);
    assert.ok(res.data.token);
    return res.data;
  }

  before(async () => {
    ctx = await startServer({
      port: 0,
      dbConfig: { ...config.db, database: testDbName }
    });
    await ctx.db.resetToSeed();

    baseUrl = `http://127.0.0.1:${ctx.port}`;
    wsUrl = `ws://127.0.0.1:${ctx.port}/ws`;

    tokens.superadmin = (await login('superadmin@datacenter.be', 'SuperAdmin123!')).token;
    tokens.noc = (await login('noc@datacenter.be', 'NocAdmin123!')).token;
    tokens.security = (await login('security@datacenter.be', 'Security123!')).token;
    tokens.clientCn = (await login('client@cloudnova.be', 'Client123!')).token;
    tokens.clientFs = (await login('client@finsecure.be', 'Client123!')).token;
    tokens.badgeownerJan = (await login('jan.peeters@cloudnova.be', 'Badge123!')).token;
  });

  after(async () => {
    if (ctx) {
      ctx.realtime.closeAll();
      await new Promise((resolve) => ctx.server.close(resolve));
      await ctx.db.close();
    }
  });

  it('returns health status and rejects invalid login', async () => {
    const health = await api('GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');

    const badLogin = await api('POST', '/api/auth/login', {
      body: { email: 'superadmin@datacenter.be', password: 'WrongPassword!' }
    });
    assert.equal(badLogin.status, 401);
  });

  it('enforces Security role as read-only on badgeowners', async () => {
    const list = await api('GET', '/api/badgeowners', { token: tokens.security });
    assert.equal(list.status, 200);
    assert.ok(list.data.length >= 5);

    const createAttempt = await api('POST', '/api/badgeowners', {
      token: tokens.security,
      body: {
        email: 'blocked@cloudnova.be',
        password: 'Password123!',
        firstName: 'Test',
        lastName: 'User',
        companyId: 'comp-cloudnova',
        badgeType: 'permanent',
        roomIds: []
      }
    });
    assert.equal(createAttempt.status, 403);
  });

  it('enforces multi-tenant isolation and granular room rules for Clients', async () => {
    const ownList = await api('GET', '/api/badgeowners', { token: tokens.clientCn });
    assert.equal(ownList.status, 200);
    assert.ok(ownList.data.every((b) => b.companyId === 'comp-cloudnova'));

    const crossRead = await api('GET', '/api/badgeowners/usr-bo-lisa', { token: tokens.clientCn });
    assert.equal(crossRead.status, 403);

    const crossRoomAssign = await api('POST', '/api/badgeowners', {
      token: tokens.clientCn,
      body: {
        email: 'crossroom@cloudnova.be',
        password: 'Password123!',
        firstName: 'Cross',
        lastName: 'Room',
        badgeType: 'permanent',
        roomIds: ['room-fs-bru-b2']
      }
    });
    assert.equal(crossRoomAssign.status, 400);

    const badTemp = await api('POST', '/api/badgeowners', {
      token: tokens.clientCn,
      body: {
        email: 'badtemp@cloudnova.be',
        password: 'Password123!',
        firstName: 'Temp',
        lastName: 'Invalid',
        badgeType: 'temporary',
        roomIds: ['room-cn-bru-a1']
      }
    });
    assert.equal(badTemp.status, 400);

    const validUntil = new Date(Date.now() + 7 * 86400000).toISOString();
    const createdTemp = await api('POST', '/api/badgeowners', {
      token: tokens.clientCn,
      body: {
        email: 'temp.contractor@cloudnova.be',
        password: 'Password123!',
        firstName: 'Lars',
        lastName: 'De Bakker',
        phone: '+32 470 99 88 77',
        badgeType: 'temporary',
        validUntil,
        roomIds: ['room-cn-bru-a1']
      }
    });
    assert.equal(createdTemp.status, 201);
    assert.equal(createdTemp.data.companyId, 'comp-cloudnova');
    assert.equal(createdTemp.data.badge.badgeType, 'temporary');
    assert.equal(createdTemp.data.roomIds.length, 1);
  });

  it('allows Badgeowner to update personal profile only and blocks privilege tampering', async () => {
    const updateOk = await api('PUT', '/api/profile', {
      token: tokens.badgeownerJan,
      body: {
        firstName: 'Jan',
        lastName: 'Peeters-Updated',
        phone: '+32 470 00 00 01'
      }
    });
    assert.equal(updateOk.status, 200);
    assert.equal(updateOk.data.user.lastName, 'Peeters-Updated');

    const tamperRole = await api('PUT', '/api/profile', {
      token: tokens.badgeownerJan,
      body: {
        role: 'superadmin'
      }
    });
    assert.equal(tamperRole.status, 403);

    const listAll = await api('GET', '/api/badgeowners', { token: tokens.badgeownerJan });
    assert.equal(listAll.status, 403);
  });

  it('verifies entry point scanner decisions and authorized badge feed', async () => {
    const granted = await api('POST', '/api/scanner/verify', {
      scannerKey: config.scannerApiKey,
      body: { badgeCode: 'BDG-2026-0001', roomId: 'room-cn-bru-a1' }
    });
    assert.equal(granted.status, 200);
    assert.equal(granted.data.granted, true);
    assert.equal(granted.data.reason, 'GRANTED');

    const noRoom = await api('POST', '/api/scanner/verify', {
      scannerKey: config.scannerApiKey,
      body: { badgeCode: 'BDG-2026-0001', roomId: 'room-cn-ant-c1' }
    });
    assert.equal(noRoom.status, 200);
    assert.equal(noRoom.data.granted, false);
    assert.equal(noRoom.data.reason, 'NO_ROOM_ACCESS');

    const expired = await api('POST', '/api/scanner/verify', {
      scannerKey: config.scannerApiKey,
      body: { badgeCode: 'BDG-2026-0003', roomId: 'room-cn-bru-a1' }
    });
    assert.equal(expired.status, 200);
    assert.equal(expired.data.granted, false);
    assert.equal(expired.data.reason, 'BADGE_EXPIRED');

    const suspended = await api('POST', '/api/scanner/verify', {
      scannerKey: config.scannerApiKey,
      body: { badgeCode: 'BDG-2026-0005', roomId: 'room-fs-ant-d1' }
    });
    assert.equal(suspended.status, 200);
    assert.equal(suspended.data.granted, false);
    assert.equal(suspended.data.reason, 'BADGE_SUSPENDED');

    const feed = await api('GET', '/api/scanner/rooms/room-cn-bru-a1/authorized-badges', {
      scannerKey: config.scannerApiKey
    });
    assert.equal(feed.status, 200);
    const codes = feed.data.badges.map((b) => b.badgeCode);
    assert.ok(codes.includes('BDG-2026-0001'));
    assert.ok(!codes.includes('BDG-2026-0003'));
  });

  it('supports Superadmin and NOC Admin workflows while restricting NOC from Superadmin infrastructure', async () => {
    const newClient = await api('POST', '/api/clients', {
      token: tokens.noc,
      body: {
        email: 'client2@finsecure.be',
        password: 'Password123!',
        firstName: 'Karel',
        lastName: 'Peeters',
        companyId: 'comp-finsecure'
      }
    });
    assert.equal(newClient.status, 201);

    const nocCompany = await api('POST', '/api/companies', {
      token: tokens.noc,
      body: { name: 'Forbidden NV', contactEmail: 'x@y.be' }
    });
    assert.equal(nocCompany.status, 403);

    const saCompany = await api('POST', '/api/companies', {
      token: tokens.superadmin,
      body: { name: 'EdgeCompute BV', vatNumber: 'BE0999.111.222', contactEmail: 'noc@edge.be' }
    });
    assert.equal(saCompany.status, 201);

    const saDelete = await api('DELETE', `/api/companies/${saCompany.data.id}`, {
      token: tokens.superadmin
    });
    assert.equal(saDelete.status, 200);
  });

  it('rejects JWT tokens in WebSocket URLs and authenticates via message payload', async () => {
    // Passing token in URL must be rejected with close code 4002
    const rejectedWs = new WebSocket(`${wsUrl}?token=${encodeURIComponent(tokens.superadmin)}`);
    const closeCode = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS close timeout')), 4000);
      rejectedWs.on('close', (code) => {
        clearTimeout(timer);
        resolve(code);
      });
      rejectedWs.on('error', reject);
    });
    assert.equal(closeCode, 4002);

    // Clean URL + first-message authentication
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS connect timeout')), 4000);
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: tokens.superadmin }));
      });
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.topic === 'system' && msg.action === 'connected') {
          clearTimeout(timer);
          resolve();
        }
      });
      ws.on('error', reject);
    });

    const patchPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS broadcast timeout')), 4000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.topic === 'badgeowners' && msg.action === 'status_changed') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    const patchRes = await api('PATCH', '/api/badgeowners/usr-bo-jan/status', {
      token: tokens.superadmin,
      body: { status: 'suspended' }
    });
    assert.equal(patchRes.status, 200);

    const wsEvent = await patchPromise;
    assert.equal(wsEvent.topic, 'badgeowners');
    assert.equal(wsEvent.action, 'status_changed');

    await api('PATCH', '/api/badgeowners/usr-bo-jan/status', {
      token: tokens.superadmin,
      body: { status: 'active' }
    });

    ws.close();
  });
});
