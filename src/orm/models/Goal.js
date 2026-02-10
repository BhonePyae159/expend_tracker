const { DataTypes } = require('sequelize');

function defineGoal(sequelize) {
  return sequelize.define(
    'Goal',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      userUid: { type: DataTypes.STRING(128), allowNull: false, field: 'user_uid' },
      title: { type: DataTypes.STRING(120), allowNull: false },
      targetAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, field: 'target_amount' },
      currentAmount: { type: DataTypes.DECIMAL(12, 2), allowNull: false, field: 'current_amount', defaultValue: 0 },
      type: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'flexible' },
      meta: { type: DataTypes.JSON, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
    },
    {
      tableName: 'goals',
      timestamps: true,
      createdAt: 'createdAt',
      updatedAt: false,
    },
  );
}

module.exports = { defineGoal };

