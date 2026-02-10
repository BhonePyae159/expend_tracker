require('dotenv').config();

function env(name, fallback) {
  const value = process.env[name];
  if (value === undefined || value === '') return fallback;
  return value;
}

function envBool(name, fallback) {
  const raw = env(name, undefined);
  if (raw === undefined) return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function envInt(name, fallback) {
  const raw = env(name, undefined);
  if (raw === undefined) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const config = {
  port: envInt('PORT', 4000),
  authDisabled: envBool('AUTH_DISABLED', false),
  corsOrigin: env('CORS_ORIGIN', '*'),
  jwt: {
    secret: env('JWT_SECRET', ''),
    expiresIn: env('JWT_EXPIRES_IN', '7d'),
  },
  mysql: {
    host: env('DB_HOST', ''),
    port: envInt('DB_PORT', 3306),
    user: env('DB_USER', ''),
    password: env('DB_PASSWORD', ''),
    database: env('DB_NAME', ''),
  },
};

module.exports = { config };
