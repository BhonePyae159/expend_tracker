const mysql = require('mysql2/promise');
const { config } = require('../src/config');
const { requireModels } = require('../src/orm');

async function ensureDatabaseExists() {
  const { host, port, user, password, database } = config.mysql;

  if (!host || !user || !database) {
    const error = new Error('Database is not configured. Set DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.');
    error.statusCode = 500;
    throw error;
  }

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: false,
  });

  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\`;`);
  await connection.end();
}

async function main() {
  await ensureDatabaseExists();
  const { sequelize } = await requireModels();
  await sequelize.sync({ alter: true });
  await sequelize.close();
  process.stdout.write('Database initialized.\n');
}

main().catch((err) => {
  process.stderr.write(`${err.message}\n`);
  process.exit(1);
});
