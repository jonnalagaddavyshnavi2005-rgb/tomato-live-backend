const pool = require("../db/pool");
const { connection } = require("../queue");
const { publishOrderEvent } = require("./events");

async function createRider(input) {
  const result = await pool.query(
    `INSERT INTO riders (name, phone, max_capacity) VALUES ($1,$2,$3) RETURNING *`,
    [input.name, input.phone || null, input.maxCapacity]
  );
  return result.rows[0];
}

async function updateLocation(riderId, latitude, longitude) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `UPDATE riders SET latitude=$2, longitude=$3, location_updated_at=NOW()
       WHERE id=$1 RETURNING id, name, latitude, longitude, location_updated_at`,
      [riderId, latitude, longitude]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return null;
    }
    await client.query("COMMIT");
    const rider = result.rows[0];
    await connection.geoadd("riders:locations", longitude, latitude, riderId);
    const active = await pool.query(
      "SELECT order_id FROM assignments WHERE rider_id=$1 AND status='ACTIVE'", [riderId]
    );
    for (const row of active.rows) {
      await publishOrderEvent(row.order_id, {
        type: "RIDER_LOCATION",
        rider: { id: rider.id, latitude, longitude, updatedAt: rider.location_updated_at }
      });
    }
    return rider;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { createRider, updateLocation };
