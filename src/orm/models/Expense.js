const { DataTypes } = require('sequelize');

function defineExpense(sequelize) {
  return sequelize.define(
    'Expense',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      userUid: { type: DataTypes.STRING(128), allowNull: false, field: 'user_uid' },
      amount: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      category: { type: DataTypes.STRING(64), allowNull: false },
      note: { type: DataTypes.STRING(255), allowNull: true },
      expenseDate: { type: DataTypes.DATEONLY, allowNull: false, field: 'expense_date' },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
    },
    {
      tableName: 'expenses',
      timestamps: true,
      createdAt: 'createdAt',
      updatedAt: false,
    },
  );
}

module.exports = { defineExpense };

