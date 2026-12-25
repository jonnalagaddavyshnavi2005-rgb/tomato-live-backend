const { connection } = require("../queue");

async function publishOrderEvent(orderId, event) {
  await connection.publish(`order:${orderId}`, JSON.stringify({
    orderId, ...event, emittedAt: new Date().toISOString()
  }));
}
module.exports = { publishOrderEvent };
