
const pool = require("../db/pool");
const { dispatchQueue } = require("../queue");
const { connection } = require("../queue");
const { publishOrderEvent } = require("./events");

async function createOrder(input) {
  const result = await pool.query(
    `INSERT INTO orders
      (customer_id, restaurant_id, delivery_latitude, delivery_longitude, carrying_weight)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [
      input.customerId,
      input.restaurantId,
      input.deliveryLatitude,
      input.deliveryLongitude,
      input.carryingWeight
    ]
  );

  return result.rows[0];
}

async function markOrderReady(orderId) {
  console.log("MARK READY REQUEST:", orderId);

  const result = await pool.query(
    `UPDATE orders SET status='READY', updated_at=NOW()
     WHERE id=$1 AND status IN ('PLACED','PREPARING')
     RETURNING *`,
    [orderId]
  );

  let order;

  if (!result.rowCount) {
    const existing = await pool.query(
      "SELECT * FROM orders WHERE id=$1",
      [orderId]
    );

    if (!existing.rowCount) return null;

    order = existing.rows[0];

    if (order.status === "ASSIGNED" || order.status === "DELIVERED") {
      console.log("ORDER ALREADY PROCESSED:", orderId, order.status);
      return order;
    }

    if (order.status !== "READY") {
      const error = new Error(
        `Order cannot be marked READY from ${order.status}`
      );
      error.status = 409;
      throw error;
    }
  } else {
    order = result.rows[0];
  }

  console.log("ADDING DISPATCH JOB:", orderId);

  const job = await dispatchQueue.add(
    "dispatch-order",
    { orderId },
    {
      jobId: `dispatch-${orderId}-${Date.now()}`,
      attempts: 8,
      backoff: {
        type: "exponential",
        delay: 1000
      },
      removeOnComplete: 1000,
      removeOnFail: 5000
    }
  );

  console.log("DISPATCH JOB ADDED:", {
    jobId: job.id,
    orderId: job.data.orderId
  });
  const redisInfo = await connection.info("server");
console.log(
  "API REDIS SERVER:",
  redisInfo.match(/run_id:.+/)?.[0]
);

  await publishOrderEvent(orderId, {
    type: "ORDER_READY",
    status: "READY"
  });

  console.log("ORDER READY EVENT PUBLISHED:", orderId);

  return order;
}

async function getOrder(orderId) {
  const result = await pool.query(
    `SELECT o.*, a.rider_id, a.assigned_at, r.name AS rider_name,
            r.latitude AS rider_latitude, r.longitude AS rider_longitude
     FROM orders o
     LEFT JOIN assignments a
       ON a.order_id=o.id AND a.status='ACTIVE'
     LEFT JOIN riders r ON r.id=a.rider_id
     WHERE o.id=$1`,
    [orderId]
  );

  return result.rows[0] || null;
}

async function completeDelivery(orderId) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const orderResult = await client.query(
      "SELECT * FROM orders WHERE id=$1 FOR UPDATE",
      [orderId]
    );

    if (!orderResult.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }

    const order = orderResult.rows[0];

    if (order.status === "DELIVERED") {
      await client.query("COMMIT");
      return order;
    }

    if (!["ASSIGNED", "PICKED_UP"].includes(order.status)) {
      const error = new Error(
        `Order cannot be delivered from ${order.status}`
      );
      error.status = 409;
      throw error;
    }

    const assignmentResult = await client.query(
      `SELECT * FROM assignments
       WHERE order_id=$1 AND status='ACTIVE'
       FOR UPDATE`,
      [orderId]
    );

    if (!assignmentResult.rowCount) {
      const error = new Error(
        "No active rider assignment exists for this order."
      );
      error.status = 409;
      throw error;
    }

    const riderId = assignmentResult.rows[0].rider_id;

    await client.query(
      `UPDATE riders
       SET current_load=GREATEST(0,current_load-$2),
           is_available=TRUE
       WHERE id=$1`,
      [riderId, order.carrying_weight]
    );

    await client.query(
      `UPDATE assignments
       SET status='COMPLETED'
       WHERE order_id=$1 AND status='ACTIVE'`,
      [orderId]
    );

    const updated = await client.query(
      `UPDATE orders
       SET status='DELIVERED', updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [orderId]
    );

    await client.query("COMMIT");

    await publishOrderEvent(orderId, {
      type: "ORDER_DELIVERED",
      status: "DELIVERED"
    });

    return updated.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  createOrder,
  markOrderReady,
  getOrder,
  completeDelivery
};
