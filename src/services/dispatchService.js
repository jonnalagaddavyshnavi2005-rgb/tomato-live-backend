const pool = require("../db/pool");
const { distanceKm, estimateEtaMinutes } = require("../utils/geo");
const { riderSpeedKmph } = require("../config");
const { publishOrderEvent } = require("./events");

async function dispatchOrder(orderId) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Lock the order first: duplicate/retried jobs cannot assign it twice.
    const orderResult = await client.query(
      "SELECT * FROM orders WHERE id=$1 FOR UPDATE", [orderId]
    );
    if (!orderResult.rowCount) { await client.query("COMMIT"); return { outcome: "ORDER_NOT_FOUND" }; }
    const order = orderResult.rows[0];

    const assigned = await client.query(
      "SELECT rider_id FROM assignments WHERE order_id=$1", [orderId]
    );
    if (assigned.rowCount) { await client.query("COMMIT"); return { outcome: "ALREADY_ASSIGNED", riderId: assigned.rows[0].rider_id }; }
    if (order.status !== "READY") { await client.query("COMMIT"); return { outcome: "NOT_READY" }; }

    // Only recently seen riders are eligible. SKIP LOCKED lets concurrent jobs choose
    // different riders rather than waiting on the same candidate.
    const candidate = await client.query(
      `SELECT id, latitude, longitude,
        (6371 * 2 * ASIN(SQRT(
          POWER(SIN(RADIANS(latitude - $1) / 2), 2) +
          COS(RADIANS($1)) * COS(RADIANS(latitude)) *
          POWER(SIN(RADIANS(longitude - $2) / 2), 2)
        ))) AS distance_km
       FROM riders
       WHERE is_available=TRUE
         AND current_load + $3 <= max_capacity
         AND latitude IS NOT NULL AND longitude IS NOT NULL
         AND location_updated_at > NOW() - INTERVAL '30 seconds'
       ORDER BY distance_km ASC
       LIMIT 1 FOR UPDATE SKIP LOCKED`,
      [order.delivery_latitude, order.delivery_longitude, order.carrying_weight]
    );

    if (!candidate.rowCount) {
      await client.query("COMMIT");
      return { outcome: "NO_RIDER_AVAILABLE" };
    }

    const rider = candidate.rows[0];
    const updatedRider = await client.query(
      `UPDATE riders SET current_load=current_load+$2,
       is_available=(current_load+$2 < max_capacity) WHERE id=$1
       RETURNING id, current_load, max_capacity`,
      [rider.id, order.carrying_weight]
    );
    if (!updatedRider.rowCount) throw new Error("Rider capacity update failed");

    await client.query(
      "INSERT INTO assignments (order_id, rider_id) VALUES ($1,$2)",
      [orderId, rider.id]
    );
    await client.query(
      "UPDATE orders SET status='ASSIGNED', updated_at=NOW() WHERE id=$1", [orderId]
    );
    await client.query("COMMIT");

    const etaMinutes = estimateEtaMinutes(Number(rider.distance_km), riderSpeedKmph);
    await publishOrderEvent(orderId, {
      type: "RIDER_ASSIGNED", status: "ASSIGNED", riderId: rider.id,
      distanceKm: Number(rider.distance_km), etaMinutes
    });
    return { outcome: "ASSIGNED", riderId: rider.id, etaMinutes };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { dispatchOrder };
