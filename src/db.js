const mysql = require('mysql2/promise');
const { config } = require('./config');

let pool;

function hasDbConfig() {
  const c = config.mysql;
  return Boolean(c.host && c.user && c.database);
}

function getPool() {
  if (!hasDbConfig()) return null;
  if (pool) return pool;
  pool = mysql.createPool({
    host: config.mysql.host,
    port: config.mysql.port,
    user: config.mysql.user,
    password: config.mysql.password,
    database: config.mysql.database,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });
  return pool;
}

async function requirePool() {
  const p = getPool();
  if (!p) {
    const error = new Error('Database is not configured. Set DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.');
    error.statusCode = 500;
    throw error;
  }
  return p;
}

module.exports = { getPool, requirePool };

