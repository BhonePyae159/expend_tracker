const { config } = require('../config');
const jwt = require('jsonwebtoken');

async function requireAuth(req, res, next) {
  if (config.authDisabled) {
    req.user = { id: 1, uid: '1', email: 'dev-user@example.com' };
    return next();
  }

  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  if (!token) {
    return res.status(401).json({ ok: false, error: 'Missing Bearer token' });
  }

  if (!config.jwt.secret) {
    return res.status(500).json({ ok: false, error: 'JWT is not configured. Set JWT_SECRET.' });
  }

  try {
    const decoded = jwt.verify(token, config.jwt.secret);
    const userId = decoded && decoded.sub ? Number(decoded.sub) : NaN;
    if (!Number.isFinite(userId)) {
      return res.status(401).json({ ok: false, error: 'Invalid token' });
    }
    req.user = { id: userId, uid: String(userId), email: decoded.email };
    return next();
  } catch (error) {
    return res.status(401).json({ ok: false, error: 'Invalid token' });
  }
}

module.exports = { requireAuth };
