import http from 'node:http';
import { config } from './config.js';
import { createDatabase } from './db/database.js';
import { initRealtime } from './ws/realtime.js';
import { createApp } from './app.js';

export function startServer({ port = config.port, dbPath } = {}) {
  const db = createDatabase(dbPath);
  let realtime = null;

  // Late-bound broadcaster so routes can emit events after HTTP + WS server initialize.
  const broadcastChange = (topic, action, meta) => {
    if (realtime) {
      realtime.broadcastChange(topic, action, meta);
    }
  };

  const app = createApp({ db, broadcastChange });
  const server = http.createServer(app);
  realtime = initRealtime(server, db);

  return new Promise((resolve) => {
    server.listen(port, () => {
      const address = server.address();
      const actualPort = typeof address === 'object' && address ? address.port : port;
      console.log(`Datacenter Badge API & WebSocket server running on http://localhost:${actualPort}`);
      resolve({ server, app, db, realtime, port: actualPort });
    });
  });
}

// Start server directly when executed as main entry point
if (import.meta.url === `file://${process.argv[1]}`) {
  startServer();
}
