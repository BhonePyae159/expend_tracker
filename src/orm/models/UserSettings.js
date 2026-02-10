const { DataTypes } = require('sequelize');

function defineUserSettings(sequelize) {
  return sequelize.define(
    'UserSettings',
    {
      userUid: { type: DataTypes.STRING(128), primaryKey: true, field: 'user_uid' },
      darkTheme: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'dark_theme' },
      language: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'English' },
      monthlyStartDay: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1, field: 'monthly_start_day' },
      currencySymbol: { type: DataTypes.STRING(8), allowNull: false, defaultValue: '฿', field: 'currency_symbol' },
      dailyReminder: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'daily_reminder' },
      reminderTime: { type: DataTypes.STRING(5), allowNull: false, defaultValue: '20:00', field: 'reminder_time' },
      spendingAlerts: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'spending_alerts' },
      goalReminder: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'goal_reminder' },
      budgetAlerts: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true, field: 'budget_alerts' },
      onboarded: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false, field: 'onboarded' },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, field: 'updated_at' },
    },
    {
      tableName: 'user_settings',
      timestamps: true,
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
    },
  );
}

module.exports = { defineUserSettings };
