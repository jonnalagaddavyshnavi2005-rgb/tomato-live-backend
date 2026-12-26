const { Worker } = require("bullmq");
const { connection } = require("./queue");
const { dispatchOrder } = require("./services/dispatchService");
const pool = require("./db/pool");

const worker = new Worker("order-dispatch", async (job) => {
  console.log(`Dispatching order ${job.data.orderId}; attempt ${job.attemptsMade + 1}`);
  const result = await dispatchOrder(job.data.orderId);
  if (result.outcome === "NO_RIDER_AVAILABLE") {
    // Throwing triggers BullMQ retry/backoff; the API request is already complete.
    throw new Error("No eligible rider currently available.");
  }
  console.log(`Dispatch result for ${job.data.orderId}:`, result);
  return result;
}, {
  connection,
  concurrency: 20,
  limiter: { max: 100, duration: 1000 }
});

worker.on("completed", (job) => console.log(`Job ${job.id} completed`));
worker.on("failed", (job, err) => console.error(`Job ${job?.id} failed:`, err.message));
worker.on("ready", () => console.log("Worker connected and ready"));
worker.on("error", (err) => console.error("Worker connection error:", err));
async function shutdown() {
  await worker.close();
  await pool.end();
  await connection.quit();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
