import { WebSocketServer, WebSocket } from 'ws';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/**
 * Initializes the WebSocket server at /ws on the shared HTTP server.
 * Validates the JWT passed via ?token=<jwt> so only authenticated users receive live updates.
 */
export function initRealtime(httpServer, db) {
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const clients = new Set();

  wss.on('connection', (socket, req) => {
    try {
      const reqUrl = new URL(req.url || '/ws', 'http://localhost');
      const token = reqUrl.searchParams.get('token');
      if (!token) {
        socket.close(4001, 'Missing JWT token');
        return;
      }

      const payload = jwt.verify(token, config.jwtSecret);
      const user = db.state.users.find((u) => u.id === payload.sub);
      if (!user) {
        socket.close(4001, 'Unknown user');
        return;
      }

      const clientMeta = {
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

      socket.on('close', () => {
        clients.delete(clientMeta);
      });

      socket.on('error', () => {
        clients.delete(clientMeta);
      });
    } catch {
      socket.close(4001, 'Invalid or expired JWT token');
    }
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

      // Tenant isolation: Clients and Badgeowners only receive events relevant to their company/self.
      if (client.role === 'client' || client.role === 'badgeowner') {
        if (meta.companyId && meta.companyId !== client.companyId) {
          continue;
        }
        if (client.role === 'badgeowner' && meta.userId && meta.userId !== client.userId) {
          // Badgeowner still wants infrastructure/company updates, not other people's badge edits.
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
