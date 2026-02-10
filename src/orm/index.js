const { getSequelize } = require('./sequelize');
const { defineBudget } = require('./models/Budget');
const { defineCategory } = require('./models/Category');
const { defineExpense } = require('./models/Expense');
const { defineGoal } = require('./models/Goal');
const { defineIncome } = require('./models/Income');
const { defineUser } = require('./models/User');
const { defineUserSettings } = require('./models/UserSettings');

let models;

function getModels() {
  if (models) return models;
  const sequelize = getSequelize();
  if (!sequelize) return null;

  const Budget = defineBudget(sequelize);
  const Category = defineCategory(sequelize);
  const Expense = defineExpense(sequelize);
  const Goal = defineGoal(sequelize);
  const Income = defineIncome(sequelize);
  const User = defineUser(sequelize);
  const UserSettings = defineUserSettings(sequelize);

  models = { sequelize, Budget, Category, Expense, Goal, Income, User, UserSettings };
  return models;
}

async function requireModels() {
  const m = getModels();
  if (!m) {
    const error = new Error('Database is not configured. Set DB_HOST/DB_USER/DB_PASSWORD/DB_NAME.');
    error.statusCode = 500;
    throw error;
  }
  return m;
}

module.exports = { getModels, requireModels };
