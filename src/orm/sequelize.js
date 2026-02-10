const { Sequelize } = require('sequelize');
const { config } = require('../config');

let sequelize;

function isDbConfigured() {
  return Boolean(config.mysql.host && config.mysql.user && config.mysql.database);
}

function getSequelize() {
  if (!isDbConfigured()) return null;
  if (sequelize) return sequelize;

  sequelize = new Sequelize(
    config.mysql.database,
    config.mysql.user,
    config.mysql.password,
    {
      host: config.mysql.host,
      port: config.mysql.port,
      dialect: 'mysql',
      logging: false,
      pool: {
        max: 10,
        min: 0,
        acquire: 30000,
        idle: 10000,
      },
    },
  );

  return sequelize;
}

async function requireSequelize() {
  const s = getSequelize();
  if (!s) {
    const error = new Error('Database is not configured. Set DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.');
    error.statusCode = 500;
    throw error;
  }
  return s;
}

module.exports = { getSequelize, requireSequelize, isDbConfigured };

