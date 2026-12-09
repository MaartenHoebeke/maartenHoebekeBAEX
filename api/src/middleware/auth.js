import jwt from 'jsonwebtoken';
import { config } from '../config.js';

/**
 * Verifies the Bearer JWT from the Authorization header and attaches
 * the fresh user record (without passwordHash) to req.user.
 */
export function createAuthMiddleware(db) {
  function authenticate(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authenticatie vereist (Bearer token ontbreekt).' });
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      return res.status(401).json({ error: 'Ongeldig of leeg authenticatietoken.' });
    }

    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db.state.users.find((u) => u.id === payload.sub);
      if (!user) {
        return res.status(401).json({ error: 'Gebruiker bestaat niet meer.' });
      }
      req.user = db.sanitizeUser(user);
      return next();
    } catch {
      return res.status(401).json({ error: 'Sessie verlopen of ongeldig token.' });
    }
  }

  /**
   * Restricts route access to one of the specified roles.
   */
  function requireRoles(...roles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Authenticatie vereist.' });
      }
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({
          error: `Onvoldoende rechten voor deze actie (vereist: ${roles.join(', ')}).`
        });
      }
      return next();
    };
  }

  /**
   * Allows either a physical entry point scanner presenting X-Scanner-Key
   * OR an authenticated dashboard user with one of the allowed roles.
   */
  function authenticateScannerOrRoles(...roles) {
    return (req, res, next) => {
      const scannerKey = req.headers['x-scanner-key'];
      if (scannerKey) {
        if (scannerKey === config.scannerApiKey) {
          req.isScannerDevice = true;
          return next();
        }
        return res.status(401).json({ error: 'Ongeldige X-Scanner-Key.' });
      }

      return authenticate(req, res, () => requireRoles(...roles)(req, res, next));
    };
  }

  return { authenticate, requireRoles, authenticateScannerOrRoles };
}
