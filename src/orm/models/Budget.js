const { DataTypes } = require('sequelize');

function defineBudget(sequelize) {
  return sequelize.define(
    'Budget',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      userUid: { type: DataTypes.STRING(128), allowNull: false, field: 'user_uid' },
      year: { type: DataTypes.INTEGER, allowNull: false },
      month: { type: DataTypes.INTEGER, allowNull: false },
      monthlyIncome: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0, field: 'monthly_income' },
      spendingLimit: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0, field: 'spending_limit' },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, field: 'updated_at' },
    },
    {
      tableName: 'budgets',
      timestamps: true,
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
      indexes: [
        {
          unique: true,
          fields: ['user_uid', 'year', 'month'],
          name: 'uniq_budget_user_month',
        },
      ],
    },
  );
}

module.exports = { defineBudget };
