const { DataTypes } = require('sequelize');

function defineCategory(sequelize) {
  return sequelize.define(
    'Category',
    {
      id: { type: DataTypes.BIGINT.UNSIGNED, autoIncrement: true, primaryKey: true },
      userUid: { type: DataTypes.STRING(128), allowNull: false, field: 'user_uid' },
      type: { type: DataTypes.STRING(16), allowNull: false },
      name: { type: DataTypes.STRING(64), allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, field: 'created_at' },
      updatedAt: { type: DataTypes.DATE, allowNull: false, field: 'updated_at' },
    },
    {
      tableName: 'categories',
      timestamps: true,
      createdAt: 'createdAt',
      updatedAt: 'updatedAt',
      indexes: [
        {
          unique: true,
          fields: ['user_uid', 'type', 'name'],
          name: 'uniq_category_user_type_name',
        },
      ],
    },
  );
}

module.exports = { defineCategory };
