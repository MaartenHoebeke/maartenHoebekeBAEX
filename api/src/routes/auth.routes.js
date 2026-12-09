import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { validatePersonFields } from '../utils/validation.js';

export function createAuthRouter(db, authMiddleware) {
  const router = Router();
  const { authenticate } = authMiddleware;

  // POST /api/auth/login -> Issue JWT (stored client-side in sessionStorage only)
  router.post('/login', async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      return res.status(400).json({ error: 'E-mailadres en wachtwoord zijn verplicht.' });
    }

    const userWithHash = await db.findUserByEmail(email, { includePasswordHash: true });
    if (!userWithHash || !bcrypt.compareSync(password, userWithHash.passwordHash)) {
      return res.status(401).json({ error: 'Ongeldige inloggegevens.' });
    }

    const { passwordHash: _ignored, ...user } = userWithHash;
    const token = jwt.sign(
      {
        sub: user.id,
        role: user.role,
        companyId: user.companyId
      },
      config.jwtSecret,
      { expiresIn: config.jwtExpiresIn }
    );

    const response = { token, user };

    if (user.role === 'badgeowner') {
      const enriched = await db.findBadgeOwnerById(user.id);
      response.badge = enriched?.badge ?? null;
      response.rooms = enriched?.rooms ?? [];
    }

    return res.status(200).json(response);
  });

  // GET /api/auth/me -> Return active user profile (plus badge/rooms for badgeowner)
  router.get('/me', authenticate, async (req, res) => {
    const user = await db.findUserById(req.user.id);
    if (!user) {
      return res.status(401).json({ error: 'Gebruiker niet gevonden.' });
    }

    const payload = { user };
    if (user.role === 'badgeowner') {
      const enriched = await db.findBadgeOwnerById(user.id);
      payload.badge = enriched?.badge ?? null;
      payload.rooms = enriched?.rooms ?? [];
    }
    return res.status(200).json(payload);
  });

  return router;
}

export function createProfileRouter(db, authMiddleware, broadcastChange = () => {}) {
  const router = Router();
  const { authenticate } = authMiddleware;

  // PUT /api/profile -> Badgeowners (and any logged-in user) can ONLY edit personal details
  router.put('/', authenticate, async (req, res) => {
    const user = await db.findUserById(req.user.id);
    if (!user) {
      return res.status(401).json({ error: 'Gebruiker niet gevonden.' });
    }

    const forbiddenFields = ['role', 'companyId', 'badgeCode', 'badgeType', 'status', 'roomIds', 'validUntil'];
    const attemptedForbidden = forbiddenFields.filter((f) => req.body?.[f] !== undefined);
    if (attemptedForbidden.length > 0) {
      return res.status(403).json({
        error: `Velden mogen niet zelf gewijzigd worden: ${attemptedForbidden.join(', ')}`
      });
    }

    const personCheck = validatePersonFields(req.body, user, { passwordRequired: false });
    if (personCheck.error) {
      return res.status(400).json({ error: personCheck.error });
    }
    const { firstName, lastName, email, phone, password: newPassword } = personCheck.data;

    if (await db.isEmailTaken(email, user.id)) {
      return res.status(409).json({ error: 'Dit e-mailadres is al in gebruik.' });
    }

    const updatedUser = await db.updateUserProfile(user.id, {
      firstName,
      lastName,
      phone,
      email,
      passwordHash: newPassword ? bcrypt.hashSync(newPassword, 10) : null,
      updatedAt: new Date().toISOString()
    });

    const topic = updatedUser.role === 'badgeowner' ? 'badgeowners' : 'users';
    broadcastChange(topic, 'updated', { userId: updatedUser.id, companyId: updatedUser.companyId });

    const payload = { user: updatedUser };
    if (updatedUser.role === 'badgeowner') {
      const enriched = await db.findBadgeOwnerById(updatedUser.id);
      payload.badge = enriched?.badge ?? null;
      payload.rooms = enriched?.rooms ?? [];
    }
    return res.status(200).json(payload);
  });

  return router;
}
