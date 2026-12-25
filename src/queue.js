const { Queue } = require("bullmq");
const IORedis = require("ioredis");
const { redisUrl } = require("./config");

const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
const dispatchQueue = new Queue("order-dispatch", { connection });
module.exports = { connection, dispatchQueue };
