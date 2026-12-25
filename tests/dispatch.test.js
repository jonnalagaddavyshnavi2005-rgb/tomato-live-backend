
jest.mock("../src/services/events", () => ({
  publishOrderEvent: jest.fn().mockResolvedValue(undefined)
}));

const pool = require("../src/db/pool");
const { dispatchOrder } = require("../src/services/dispatchService");
const { completeDelivery } = require("../src/services/orderService");
const { dispatchQueue, connection } = require("../src/queue");

let riderIds = [];
let orderIds = [];

async function createRider(name, latitude, longitude, capacity) {
  const result = await pool.query(
    `INSERT INTO riders
      (name, max_capacity, latitude, longitude, location_updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     RETURNING id`,
    [name, capacity, latitude, longitude]
  );

  const id = result.rows[0].id;
  riderIds.push(id);
  return id;
}

async function createReadyOrder(weight = 3) {
  const result = await pool.query(
    `INSERT INTO orders
      (customer_id, restaurant_id, delivery_latitude,
       delivery_longitude, carrying_weight, status)
     VALUES ($1, $2, $3, $4, $5, 'READY')
     RETURNING id`,
    ["test-customer", "test-restaurant", 17.001, 82.201, weight]
  );

  const id = result.rows[0].id;
  orderIds.push(id);
  return id;
}

// Clean test records after every test.
afterEach(async () => {
  if (orderIds.length > 0) {
    await pool.query(
      "DELETE FROM assignments WHERE order_id = ANY($1::uuid[])",
      [orderIds]
    );

    await pool.query(
      "DELETE FROM orders WHERE id = ANY($1::uuid[])",
      [orderIds]
    );
  }

  if (riderIds.length > 0) {
    await pool.query(
      "DELETE FROM riders WHERE id = ANY($1::uuid[])",
      [riderIds]
    );
  }

  riderIds = [];
  orderIds = [];
});

// Close background connections after all tests.
afterAll(async () => {
  try {
    await dispatchQueue.close();
  } finally {
    try {
      if (connection.status !== "end") {
        await connection.quit();
      }
    } finally {
      await pool.end();
    }
  }
});

describe("Dispatch service", () => {
  test("assigns the nearest eligible rider", async () => {
    const nearestRider = await createRider(
      "Nearest Test Rider", 17.001, 82.201, 10
    );

    await createRider(
      "Far Test Rider", 17.020, 82.220, 10
    );

    const orderId = await createReadyOrder(3);
    const result = await dispatchOrder(orderId);

    expect(result.outcome).toBe("ASSIGNED");
    expect(result.riderId).toBe(nearestRider);
  });

  test("does not assign the same order twice", async () => {
    const riderId = await createRider(
      "Duplicate Test Rider", 17.001, 82.201, 10
    );

    const orderId = await createReadyOrder(3);

    const firstResult = await dispatchOrder(orderId);
    const secondResult = await dispatchOrder(orderId);

    expect(firstResult.outcome).toBe("ASSIGNED");
    expect(secondResult.outcome).toBe("ALREADY_ASSIGNED");
    expect(secondResult.riderId).toBe(riderId);

    const assignments = await pool.query(
      "SELECT * FROM assignments WHERE order_id = $1",
      [orderId]
    );

    expect(assignments.rowCount).toBe(1);
  });

  test("does not assign an order beyond rider capacity", async () => {
    await createRider(
      "Small Capacity Rider", 17.001, 82.201, 2
    );

    const orderId = await createReadyOrder(3);
    const result = await dispatchOrder(orderId);

    expect(result.outcome).toBe("NO_RIDER_AVAILABLE");

    const assignments = await pool.query(
      "SELECT * FROM assignments WHERE order_id = $1",
      [orderId]
    );

    expect(assignments.rowCount).toBe(0);
  });

  test("completing delivery releases rider capacity", async () => {
    const riderId = await createRider(
      "Delivery Test Rider", 17.001, 82.201, 10
    );

    const orderId = await createReadyOrder(3);
    const dispatchResult = await dispatchOrder(orderId);

    expect(dispatchResult.outcome).toBe("ASSIGNED");

    const beforeDelivery = await pool.query(
      "SELECT current_load FROM riders WHERE id = $1",
      [riderId]
    );

    expect(Number(beforeDelivery.rows[0].current_load)).toBe(3);

    const deliveredOrder = await completeDelivery(orderId);

    expect(deliveredOrder.status).toBe("DELIVERED");

    const afterDelivery = await pool.query(
      "SELECT current_load, is_available FROM riders WHERE id = $1",
      [riderId]
    );

    expect(Number(afterDelivery.rows[0].current_load)).toBe(0);
    expect(afterDelivery.rows[0].is_available).toBe(true);

    const assignment = await pool.query(
      "SELECT status FROM assignments WHERE order_id = $1",
      [orderId]
    );

    expect(assignment.rows[0].status).toBe("COMPLETED");
  });

  test("does not assign an order when no rider is available", async () => {
    const orderId = await createReadyOrder(3);
    const result = await dispatchOrder(orderId);

    expect(result.outcome).toBe("NO_RIDER_AVAILABLE");

    const assignments = await pool.query(
      "SELECT * FROM assignments WHERE order_id = $1",
      [orderId]
    );

    expect(assignments.rowCount).toBe(0);
  });

  test("handles two concurrent orders without exceeding rider capacity", async () => {
    const rider1 = await createRider(
      "Concurrent Rider 1", 17.001, 82.201, 3
    );

    const rider2 = await createRider(
      "Concurrent Rider 2", 17.002, 82.202, 3
    );

    const order1 = await createReadyOrder(3);
    const order2 = await createReadyOrder(3);

    const results = await Promise.all([
      dispatchOrder(order1),
      dispatchOrder(order2)
    ]);

    expect(results[0].outcome).toBe("ASSIGNED");
    expect(results[1].outcome).toBe("ASSIGNED");

    expect([rider1, rider2]).toContain(results[0].riderId);
    expect([rider1, rider2]).toContain(results[1].riderId);

    expect(results[0].riderId).not.toBe(results[1].riderId);

    const assignments = await pool.query(
      `SELECT order_id, rider_id FROM assignments
       WHERE order_id = ANY($1::uuid[])`,
      [[order1, order2]]
    );

    expect(assignments.rowCount).toBe(2);

    const riders = await pool.query(
      `SELECT id, current_load, max_capacity, is_available
       FROM riders
       WHERE id = ANY($1::uuid[])`,
      [[rider1, rider2]]
    );

    expect(riders.rowCount).toBe(2);

    for (const rider of riders.rows) {
      expect(Number(rider.current_load)).toBe(3);
      expect(Number(rider.current_load)).toBeLessThanOrEqual(
        Number(rider.max_capacity)
      );
      expect(rider.is_available).toBe(false);
    }
  });
});
