const app = require("./app");
const pool = require("./db/pool");
const { connection } = require("./queue");
const { port } = require("./config");

const server = app.listen(port, () => console.log(`Tomato Live API listening on :${port}`));

async function shutdown(signal) {
  console.log(`${signal} received; shutting down API...`);
  server.close(async () => {
    await pool.end();
    await connection.quit();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
