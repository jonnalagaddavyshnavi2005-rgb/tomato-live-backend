const { Pool } = require("pg");
const { databaseUrl } = require("../config");

const pool = new Pool({ connectionString: databaseUrl, max: 20 });
pool.on("error", (err) => console.error("Unexpected PostgreSQL pool error", err));
module.exports = pool;
