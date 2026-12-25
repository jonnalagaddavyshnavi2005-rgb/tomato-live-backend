const fs = require("fs");
const path = require("path");
const pool = require("./pool");

(async () => {
  try {
    const sql = fs.readFileSync(path.join(__dirname, "../../migrations/001_init.sql"), "utf8");
    await pool.query(sql);
    console.log("Database migration completed.");
  } catch (err) {
    console.error("Migration failed:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
