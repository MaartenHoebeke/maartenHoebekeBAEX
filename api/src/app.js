import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { createAuthRouter, createProfileRouter } from './routes/auth.routes.js';

/**
 * Builds the Express application with injected database and WebSocket broadcaster
 * so both production server and automated integration tests share identical wiring.
 */
export function createApp({ db, broadcastChange = () => {}, extraRoutes = null }) {
  const app = express();
  const authMiddleware = createAuthMiddleware(db);

  app.use(
    cors({
      origin: config.corsOrigin,
      credentials: false
    })
  );
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'datacenter-badge-api',
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth', createAuthRouter(db, authMiddleware));
  app.use('/api/profile', createProfileRouter(db, authMiddleware, broadcastChange));

  if (typeof extraRoutes === 'function') {
    extraRoutes(app, { db, authMiddleware, broadcastChange });
  }

  // Fallback 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint niet gevonden.' });
  });

  // Centralized error handler
  app.use((err, _req, res, _next) => {
    console.error('[API Error]', err);
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Interne serverfout.' });
  });

  return app;
}
