const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { config } = require('./config');
const { requireAuth } = require('./middleware/auth');
const { requireModels } = require('./orm');
const { isDbConfigured } = require('./orm/sequelize');

const app = express();

app.use(
  cors({
    origin: config.corsOrigin === '*' ? true : config.corsOrigin,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  if (!email) return false;
  if (email.length > 190) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function hashPassword(password) {
  const value = String(password || '');
  const iterations = 120000;
  const salt = crypto.randomBytes(16).toString('base64');
  const derivedKey = crypto.pbkdf2Sync(value, salt, iterations, 32, 'sha256').toString('base64');
  return `pbkdf2_sha256$${iterations}$${salt}$${derivedKey}`.replace(/\$\$/g, '$');
}

function verifyPassword(password, stored) {
  const raw = String(stored || '');
  const parts = raw.split('$');
  if (parts.length !== 4) return false;
  const [algo, iterRaw, salt, expectedB64] = parts;
  if (algo !== 'pbkdf2_sha256') return false;
  const iterations = Number(iterRaw);
  if (!Number.isInteger(iterations) || iterations < 1) return false;

  let expected;
  try {
    expected = Buffer.from(expectedB64, 'base64');
  } catch (_) {
    return false;
  }
  if (expected.length === 0) return false;

  const actual = crypto.pbkdf2Sync(String(password || ''), salt, iterations, expected.length, 'sha256');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signAccessToken(user) {
  if (!config.jwt.secret) {
    const error = new Error('JWT is not configured. Set JWT_SECRET.');
    error.statusCode = 500;
    throw error;
  }

  return jwt.sign(
    { email: user.email },
    config.jwt.secret,
    { subject: String(user.id), expiresIn: config.jwt.expiresIn },
  );
}

function toIsoDate(value) {
  return value.toISOString().slice(0, 10);
}

function getMonthWindow(year, month) {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));
  return { start: toIsoDate(start), end: toIsoDate(end) };
}

app.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'financial-planner-backend',
    time: new Date().toISOString(),
    authDisabled: config.authDisabled,
    dbConfigured: isDbConfigured(),
  });
});

app.post('/v1/auth/register', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body && req.body.email);
    const password = String((req.body && req.body.password) || '');
    const nameRaw = req.body && req.body.name !== undefined ? String(req.body.name).trim() : '';
    const name = nameRaw ? nameRaw.slice(0, 120) : null;

    if (!isValidEmail(email)) {
      return res.status(400).json({ ok: false, error: 'Invalid email' });
    }
    if (password.length < 8) {
      return res.status(400).json({ ok: false, error: 'Password must be at least 8 characters' });
    }

    const { User, Category } = await requireModels();
    const existing = await User.findOne({ where: { email }, attributes: ['id'] });
    if (existing) {
      return res.status(409).json({ ok: false, error: 'Email already in use' });
    }

    const created = await User.create({ email, name, passwordHash: hashPassword(password) });
    const token = signAccessToken(created);

    // Seed default categories
    const expenseCategories = [
      'Food & Drinks', 'Shopping', 'Daily', 'Transport', 'Travel', 'Devices',
      'Social', 'Housing', 'Gifts', 'Communication', 'Clothing', 'Entertainment',
      'Beauty', 'Medical', 'Tax', 'Education', 'Baby', 'Pet', 'Transfer to another'
    ];
    const incomeCategories = ['Salary', 'Bonus', 'Investment', 'Part-time', 'Allowance'];

    const categoryPayloads = [
      ...expenseCategories.map(name => ({ userUid: created.uid, type: 'expense', name })),
      ...incomeCategories.map(name => ({ userUid: created.uid, type: 'income', name }))
    ];
    
    await Category.bulkCreate(categoryPayloads, { ignoreDuplicates: true });

    res.status(201).json({
      ok: true,
      token,
      user: { id: created.id, email: created.email, name: created.name },
    });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/auth/login', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body && req.body.email);
    const password = String((req.body && req.body.password) || '');
    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ ok: false, error: 'Email and password are required' });
    }

    const { User } = await requireModels();
    const user = await User.findOne({
      where: { email },
      attributes: ['id', 'email', 'name', 'passwordHash'],
    });
    if (!user) {
      return res.status(401).json({ ok: false, error: 'Invalid email or password' });
    }
    if (!verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ ok: false, error: 'Invalid email or password' });
    }

    const token = signAccessToken(user);
    res.json({ ok: true, token, user: { id: user.id, email: user.email, name: user.name } });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/me', requireAuth, (req, res) => {
  res.json({ ok: true, uid: req.user.uid });
});

app.get('/v1/profile', requireAuth, async (req, res, next) => {
  try {
    const { User } = await requireModels();
    const user = await User.findByPk(req.user.id, { attributes: ['id', 'email', 'name'] });
    if (!user) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true, data: { id: user.id, email: user.email, name: user.name } });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/profile', requireAuth, async (req, res, next) => {
  try {
    const { name, email } = req.body || {};
    const updates = {};

    if (name !== undefined) {
      const trimmed = String(name).trim();
      updates.name = trimmed ? trimmed.slice(0, 120) : null;
    }

    if (email !== undefined) {
      const nextEmail = normalizeEmail(email);
      if (!isValidEmail(nextEmail)) {
        return res.status(400).json({ ok: false, error: 'Invalid email' });
      }

      const { User } = await requireModels();
      const existing = await User.findOne({ where: { email: nextEmail }, attributes: ['id'] });
      if (existing && Number(existing.id) !== Number(req.user.id)) {
        return res.status(409).json({ ok: false, error: 'Email already in use' });
      }

      updates.email = nextEmail;
    }

    const { User } = await requireModels();
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ ok: false, error: 'Not found' });
    await user.update(updates);
    res.json({ ok: true, data: { id: user.id, email: user.email, name: user.name } });
  } catch (error) {
    next(error);
  }
});

app.delete('/v1/profile', requireAuth, async (req, res, next) => {
  try {
    const {
      sequelize,
      Budget,
      Category,
      Expense,
      Goal,
      Income,
      User,
      UserSettings,
    } = await requireModels();

    await sequelize.transaction(async (t) => {
      await Expense.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await Income.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await Goal.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await Budget.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await Category.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await UserSettings.destroy({ where: { userUid: req.user.uid }, transaction: t });
      await User.destroy({ where: { id: req.user.id }, transaction: t });
    });

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/categories', requireAuth, async (req, res, next) => {
  try {
    const type = req.query && req.query.type !== undefined ? String(req.query.type) : '';
    if (type && type !== 'expense' && type !== 'income') {
      return res.status(400).json({ ok: false, error: 'type must be expense or income' });
    }

    const { Category } = await requireModels();
    const where = { userUid: req.user.uid };
    if (type) where.type = type;
    const rows = await Category.findAll({
      where,
      order: [
        ['type', 'ASC'],
        ['name', 'ASC'],
      ],
      attributes: ['id', 'type', 'name'],
    });
    res.json({ ok: true, data: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/categories', requireAuth, async (req, res, next) => {
  try {
    const { type, name } = req.body || {};
    const normalizedType = String(type || '');
    if (normalizedType !== 'expense' && normalizedType !== 'income') {
      return res.status(400).json({ ok: false, error: 'type must be expense or income' });
    }

    const normalizedName = String(name || '').trim().slice(0, 64);
    if (!normalizedName) {
      return res.status(400).json({ ok: false, error: 'name is required' });
    }

    const { Category } = await requireModels();
    const existing = await Category.findOne({
      where: { userUid: req.user.uid, type: normalizedType, name: normalizedName },
      attributes: ['id'],
    });
    if (existing) return res.status(409).json({ ok: false, error: 'Already exists' });

    const created = await Category.create({ userUid: req.user.uid, type: normalizedType, name: normalizedName });
    res.status(201).json({ ok: true, id: created.id });
  } catch (error) {
    next(error);
  }
});

app.delete('/v1/categories/:id', requireAuth, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ ok: false, error: 'Invalid id' });
    const { Category } = await requireModels();
    const deleted = await Category.destroy({ where: { id, userUid: req.user.uid } });
    if (deleted === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/budget', requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const month = req.query && req.query.month !== undefined ? Number(req.query.month) : now.getUTCMonth() + 1;
    const year = req.query && req.query.year !== undefined ? Number(req.query.year) : now.getUTCFullYear();
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ ok: false, error: 'month must be 1..12' });
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ ok: false, error: 'year must be 2000..2100' });
    }

    const { Budget } = await requireModels();
    const [budget, created] = await Budget.findOrCreate({
      where: { userUid: req.user.uid, year, month },
      defaults: { userUid: req.user.uid, year, month, monthlyIncome: 0, spendingLimit: 0 },
    });

    res.json({
      ok: true,
      created,
      data: {
        id: budget.id,
        year: budget.year,
        month: budget.month,
        monthlyIncome: budget.monthlyIncome,
        spendingLimit: budget.spendingLimit,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/budget', requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const month = req.body && req.body.month !== undefined ? Number(req.body.month) : now.getUTCMonth() + 1;
    const year = req.body && req.body.year !== undefined ? Number(req.body.year) : now.getUTCFullYear();
    const { monthlyIncome, spendingLimit } = req.body || {};

    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ ok: false, error: 'month must be 1..12' });
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ ok: false, error: 'year must be 2000..2100' });
    }

    const nextValues = {};
    if (monthlyIncome !== undefined) {
      const v = Number(monthlyIncome);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ ok: false, error: 'monthlyIncome must be >= 0' });
      nextValues.monthlyIncome = v;
    }
    if (spendingLimit !== undefined) {
      const v = Number(spendingLimit);
      if (!Number.isFinite(v) || v < 0) return res.status(400).json({ ok: false, error: 'spendingLimit must be >= 0' });
      nextValues.spendingLimit = v;
    }

    const { Budget } = await requireModels();
    const [budget] = await Budget.findOrCreate({
      where: { userUid: req.user.uid, year, month },
      defaults: { userUid: req.user.uid, year, month, monthlyIncome: 0, spendingLimit: 0 },
    });
    await budget.update(nextValues);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/overview', requireAuth, async (req, res, next) => {
  try {
    const now = new Date();
    const month = req.query && req.query.month !== undefined ? Number(req.query.month) : now.getUTCMonth() + 1;
    const year = req.query && req.query.year !== undefined ? Number(req.query.year) : now.getUTCFullYear();
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return res.status(400).json({ ok: false, error: 'month must be 1..12' });
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ ok: false, error: 'year must be 2000..2100' });
    }

    const { start, end } = getMonthWindow(year, month);
    const { Expense, Income } = await requireModels();
    const [expenseTotalRaw, incomeTotalRaw] = await Promise.all([
      Expense.sum('amount', {
        where: {
          userUid: req.user.uid,
          expenseDate: { [Op.gte]: start, [Op.lt]: end },
        },
      }),
      Income.sum('amount', {
        where: {
          userUid: req.user.uid,
          incomeDate: { [Op.gte]: start, [Op.lt]: end },
        },
      }),
    ]);

    const [recentExpenses, recentIncomes] = await Promise.all([
      Expense.findAll({
        where: { userUid: req.user.uid },
        order: [
          ['expenseDate', 'DESC'],
          ['id', 'DESC'],
        ],
        limit: 5,
        attributes: ['id', 'amount', 'category', 'note', 'expenseDate', 'createdAt'],
      }),
      Income.findAll({
        where: { userUid: req.user.uid },
        order: [
          ['incomeDate', 'DESC'],
          ['id', 'DESC'],
        ],
        limit: 5,
        attributes: ['id', 'amount', 'category', 'note', 'incomeDate', 'createdAt'],
      }),
    ]);

    res.json({
      ok: true,
      data: {
        year,
        month,
        window: { start, end },
        totals: {
          expenses: expenseTotalRaw || 0,
          incomes: incomeTotalRaw || 0,
        },
        recent: {
          expenses: recentExpenses,
          incomes: recentIncomes,
        },
      },
    });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/user-settings', requireAuth, async (req, res, next) => {
  try {
    const { UserSettings } = await requireModels();
    const [settings, created] = await UserSettings.findOrCreate({
      where: { userUid: req.user.uid },
      defaults: { userUid: req.user.uid, onboarded: false },
    });
    res.json({
      ok: true,
      created,
      data: {
        darkTheme: settings.darkTheme,
        language: settings.language,
        monthlyStartDay: settings.monthlyStartDay,
        currencySymbol: settings.currencySymbol,
        dailyReminder: settings.dailyReminder,
        reminderTime: settings.reminderTime,
        spendingAlerts: settings.spendingAlerts,
        goalReminder: settings.goalReminder,
        budgetAlerts: settings.budgetAlerts,
        onboarded: settings.onboarded,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/user-settings', requireAuth, async (req, res, next) => {
  try {
    const {
      darkTheme,
      language,
      monthlyStartDay,
      currencySymbol,
      dailyReminder,
      reminderTime,
      spendingAlerts,
      goalReminder,
      budgetAlerts,
      onboarded,
    } = req.body || {};

    if (monthlyStartDay !== undefined) {
      const day = Number(monthlyStartDay);
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        return res.status(400).json({ ok: false, error: 'monthlyStartDay must be an integer 1..31' });
      }
    }

    if (reminderTime !== undefined) {
      const value = String(reminderTime);
      if (!/^\d{2}:\d{2}$/.test(value)) {
        return res.status(400).json({ ok: false, error: 'reminderTime must be HH:MM' });
      }
    }

    if (language !== undefined && typeof language !== 'string') {
      return res.status(400).json({ ok: false, error: 'language must be a string' });
    }

    if (currencySymbol !== undefined && typeof currencySymbol !== 'string') {
      return res.status(400).json({ ok: false, error: 'currencySymbol must be a string' });
    }

    if (onboarded !== undefined && onboarded !== true) {
      return res.status(400).json({ ok: false, error: 'onboarded must be true when provided' });
    }

    const nextValues = {};
    if (darkTheme !== undefined) nextValues.darkTheme = Boolean(darkTheme);
    if (language !== undefined) nextValues.language = String(language);
    if (monthlyStartDay !== undefined) nextValues.monthlyStartDay = Number(monthlyStartDay);
    if (currencySymbol !== undefined) nextValues.currencySymbol = String(currencySymbol);
    if (dailyReminder !== undefined) nextValues.dailyReminder = Boolean(dailyReminder);
    if (reminderTime !== undefined) nextValues.reminderTime = String(reminderTime);
    if (spendingAlerts !== undefined) nextValues.spendingAlerts = Boolean(spendingAlerts);
    if (goalReminder !== undefined) nextValues.goalReminder = Boolean(goalReminder);
    if (budgetAlerts !== undefined) nextValues.budgetAlerts = Boolean(budgetAlerts);
    if (onboarded === true) nextValues.onboarded = true;

    const { UserSettings } = await requireModels();
    const [settings] = await UserSettings.findOrCreate({
      where: { userUid: req.user.uid },
      defaults: { userUid: req.user.uid, onboarded: false },
    });

    await settings.update(nextValues);

    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/expenses', requireAuth, async (req, res, next) => {
  try {
    const { Expense } = await requireModels();
    const rows = await Expense.findAll({
      where: { userUid: req.user.uid },
      order: [
        ['expenseDate', 'DESC'],
        ['id', 'DESC'],
      ],
      attributes: ['id', 'amount', 'category', 'note', 'expenseDate', 'createdAt'],
    });
    res.json({ ok: true, data: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/expenses', requireAuth, async (req, res, next) => {
  try {
    const { amount, category, note, expenseDate } = req.body || {};
    if (amount === undefined || category === undefined || expenseDate === undefined) {
      return res.status(400).json({ ok: false, error: 'amount, category, expenseDate are required' });
    }
    const { Expense } = await requireModels();
    const created = await Expense.create({
      userUid: req.user.uid,
      amount,
      category: String(category),
      note: note ? String(note) : null,
      expenseDate: String(expenseDate),
    });
    res.status(201).json({ ok: true, id: created.id });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/expenses/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { amount, category, note, expenseDate } = req.body || {};
    const { Expense } = await requireModels();
    const [updated] = await Expense.update(
      {
        amount,
        category: String(category),
        note: note ? String(note) : null,
        expenseDate: String(expenseDate),
      },
      { where: { id: Number(id), userUid: req.user.uid } },
    );
    if (updated === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/v1/expenses/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { Expense } = await requireModels();
    const deleted = await Expense.destroy({ where: { id: Number(id), userUid: req.user.uid } });
    if (deleted === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/incomes', requireAuth, async (req, res, next) => {
  try {
    const { Income } = await requireModels();
    const rows = await Income.findAll({
      where: { userUid: req.user.uid },
      order: [
        ['incomeDate', 'DESC'],
        ['id', 'DESC'],
      ],
      attributes: ['id', 'amount', 'category', 'note', 'incomeDate', 'createdAt'],
    });
    res.json({ ok: true, data: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/incomes', requireAuth, async (req, res, next) => {
  try {
    const { amount, category, note, incomeDate } = req.body || {};
    if (amount === undefined || category === undefined || incomeDate === undefined) {
      return res.status(400).json({ ok: false, error: 'amount, category, incomeDate are required' });
    }
    const { Income } = await requireModels();
    const created = await Income.create({
      userUid: req.user.uid,
      amount,
      category: String(category),
      note: note ? String(note) : null,
      incomeDate: String(incomeDate),
    });
    res.status(201).json({ ok: true, id: created.id });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/incomes/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { amount, category, note, incomeDate } = req.body || {};
    const { Income } = await requireModels();
    const [updated] = await Income.update(
      {
        amount,
        category: String(category),
        note: note ? String(note) : null,
        incomeDate: String(incomeDate),
      },
      { where: { id: Number(id), userUid: req.user.uid } },
    );
    if (updated === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/v1/incomes/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { Income } = await requireModels();
    const deleted = await Income.destroy({ where: { id: Number(id), userUid: req.user.uid } });
    if (deleted === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/v1/goals', requireAuth, async (req, res, next) => {
  try {
    const { Goal } = await requireModels();
    const rows = await Goal.findAll({
      where: { userUid: req.user.uid },
      order: [['id', 'DESC']],
      attributes: ['id', 'title', 'targetAmount', 'currentAmount', 'type', 'meta', 'createdAt'],
    });
    res.json({ ok: true, data: rows });
  } catch (error) {
    next(error);
  }
});

app.post('/v1/goals', requireAuth, async (req, res, next) => {
  try {
    const { title, targetAmount, type, meta } = req.body || {};
    if (!title || targetAmount === undefined) {
      return res.status(400).json({ ok: false, error: 'title and targetAmount are required' });
    }
    const { Goal } = await requireModels();
    const created = await Goal.create({
      userUid: req.user.uid,
      title: String(title),
      targetAmount,
      currentAmount: 0,
      type: type ? String(type) : 'flexible',
      meta: meta || null,
    });
    res.status(201).json({ ok: true, id: created.id });
  } catch (error) {
    next(error);
  }
});

app.put('/v1/goals/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, targetAmount, currentAmount, meta } = req.body || {};
    const { Goal } = await requireModels();
    
    const updates = {};
    if (title !== undefined) updates.title = String(title);
    if (targetAmount !== undefined) updates.targetAmount = targetAmount;
    if (currentAmount !== undefined) updates.currentAmount = currentAmount;
    if (meta !== undefined) updates.meta = meta;

    const [updated] = await Goal.update(
      updates,
      { where: { id: Number(id), userUid: req.user.uid } },
    );
    if (updated === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/v1/goals/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    const { Goal } = await requireModels();
    const deleted = await Goal.destroy({ where: { id: Number(id), userUid: req.user.uid } });
    if (deleted === 0) return res.status(404).json({ ok: false, error: 'Not found' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.use((req, res) => {
  res.status(404).json({ ok: false, error: 'Not found' });
});

app.use((err, req, res, next) => {
  const status = err.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  res.status(status).json({
    ok: false,
    error: err.message || 'Internal error',
  });
});

async function start() {
  if (isDbConfigured()) {
    try {
      const { sequelize } = await requireModels();
      await sequelize.sync({ alter: true });
      process.stdout.write('Database synchronized.\n');
    } catch (error) {
      process.stderr.write(`Failed to initialize database: ${error.message}\n`);
    }
  }

  app.listen(config.port, () => {
    process.stdout.write(`Backend running on http://localhost:${config.port}\n`);
  });
}

start();
