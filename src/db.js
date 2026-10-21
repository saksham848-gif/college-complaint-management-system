const mysql = require('mysql2/promise');

function createDatabase(options) {
  const pool = mysql.createPool(options);
  return {
    pool,
    query: (sql, params) => pool.execute(sql, params),
    close: () => pool.end()
  };
}

module.exports = { createDatabase };
