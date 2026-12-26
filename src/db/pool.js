
const { Pool } = require("pg");
const { databaseUrl } = require("../config");

const pool = new Pool({
  connectionString: databaseUrl,
  max: 10,
  ssl: {
    rejectUnauthorized: false
  },
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

module.exports = pool;
