require("dotenv").config();

module.exports = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL,
  apiKey: process.env.API_KEY || "local-dev-key",
  riderSpeedKmph: Number(process.env.RIDER_AVERAGE_SPEED_KMPH || 20)
};
