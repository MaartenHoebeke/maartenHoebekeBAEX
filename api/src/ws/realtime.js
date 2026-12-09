import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/**
 * Initializes the WebSocket server at /ws on the shared HTTP server.
 * Security: Tokens in the URL query string are strictly forbidden (closed with 4002).
 * Clients must authenticate immediately after opening via { type: 'auth', token }.
 */
export function initRealtime(httpServer, db) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const clients = new Set();

  wss.on('connection', (socket, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    if (reqUrl.searchParams.has('token') || reqUrl.searchParams.has('jwt')) {
      socket.close(4002, 'Tokens are not allowed in URLs; authenticate via message.');
      return;
    }

    let clientMeta = null;
    const authTimer = setTimeout(() => {
      if (!clientMeta) {
        socket.close(4001, 'Authentication timeout');
      }
    }, 5000);

    socket.on('message', async (raw) => {
      if (clientMeta) return;

      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.type !== 'auth' || typeof msg?.token !== 'string' || !msg.token) {
          clearTimeout(authTimer);
          socket.close(4001, 'Expected { type: "auth", token }');
          return;
        }

        const payload = jwt.verify(msg.token, config.jwtSecret);
        const user = await db.findUserById(payload.sub);
        if (!user) {
          clearTimeout(authTimer);
          socket.close(4001, 'Unknown user');
          return;
        }

        clearTimeout(authTimer);
        clientMeta = {
          socket,
          userId: user.id,
          role: user.role,
          companyId: user.companyId
        };
        clients.add(clientMeta);

        socket.send(
          JSON.stringify({
            topic: 'system',
            action: 'connected',
            meta: { role: user.role },
            timestamp: new Date().toISOString()
          })
        );
      } catch {
        clearTimeout(authTimer);
        socket.close(4001, 'Invalid or expired JWT token');
      }
    });

    socket.on('close', () => {
      clearTimeout(authTimer);
      if (clientMeta) clients.delete(clientMeta);
    });

    socket.on('error', () => {
      clearTimeout(authTimer);
      if (clientMeta) clients.delete(clientMeta);
    });
  });

  /**
   * Broadcasts a change notification to connected WebSocket clients so the Angular UI
   * can silently re-fetch affected state via Signals (no hard refresh required).
   */
  function broadcastChange(topic, action, meta = {}) {
    const message = JSON.stringify({
      topic,
      action,
      meta,
      timestamp: new Date().toISOString()
    });

    for (const client of clients) {
      if (client.socket.readyState !== WebSocket.OPEN) continue;

      if (client.role === 'client' || client.role === 'badgeowner') {
        if (meta.companyId && meta.companyId !== client.companyId) {
          continue;
        }
        if (client.role === 'badgeowner' && meta.userId && meta.userId !== client.userId) {
          if (topic === 'badgeowners' || topic === 'scans') continue;
        }
      }

      client.socket.send(message);
    }
  }

  function closeAll() {
    for (const client of clients) {
      client.socket.close();
    }
    clients.clear();
    wss.close();
  }

  return { wss, broadcastChange, closeAll };
}
