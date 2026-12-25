
const { performance } = require("node:perf_hooks");
const { Pool } = require("pg");

const BASE_URL = "http://localhost:3000";
const API_KEY = "local-dev-key";

const RIDER_COUNT = 5;
const ORDER_COUNT = 10;
const MAX_WAIT_MS = 60000;

const db = new Pool({
  connectionString:
    "postgres://tomato:tomato@localhost:5432/tomato"
});

const headers = {
  "Content-Type": "application/json",
  "x-api-key": API_KEY
};

const riderIds = [];
const orderIds = [];

async function apiRequest(path, method = "GET", body) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `${method} ${path} failed: ${response.status} ${JSON.stringify(data)}`
    );
  }

  return data;
}

async function cleanup() {
  console.log("\nCleaning up test records...");

  if (orderIds.length) {
    await db.query(
      "DELETE FROM assignments WHERE order_id = ANY($1::uuid[])",
      [orderIds]
    );

    await db.query(
      "DELETE FROM orders WHERE id = ANY($1::uuid[])",
      [orderIds]
    );
  }

  if (riderIds.length) {
    await db.query(
      "DELETE FROM riders WHERE id = ANY($1::uuid[])",
      [riderIds]
    );
  }

  console.log("Test records cleaned up.");
}

async function runTest() {
  const startTime = performance.now();

  try {
    console.log("Creating test riders...");

    for (let i = 0; i < RIDER_COUNT; i++) {
      const result = await apiRequest("/api/riders", "POST", {
        name: `Load Test Rider ${Date.now()}-${i}`,
        maxCapacity: 2
      });

      const riderId = result.rider.id;
      riderIds.push(riderId);

      await apiRequest(
        `/api/riders/${riderId}/location`,
        "PUT",
        {
          latitude: 17.001 + i * 0.0001,
          longitude: 82.201 + i * 0.0001
        }
      );
    }

    console.log(`${RIDER_COUNT} riders created and locations updated.`);

    console.log("\nCreating test orders...");

    for (let i = 0; i < ORDER_COUNT; i++) {
      const result = await apiRequest("/api/orders", "POST", {
        customerId: `load-test-customer-${i}`,
        restaurantId: "load-test-restaurant",
        deliveryLatitude: 17.001,
        deliveryLongitude: 82.201,
        carryingWeight: 1
      });

      orderIds.push(result.order.id);
    }

    console.log(`${ORDER_COUNT} orders created.`);

    console.log("\nMarking orders READY and queuing dispatch...");

    const readyStart = performance.now();

    await Promise.all(
      orderIds.map((id) =>
        apiRequest(`/api/orders/${id}/ready`, "POST")
      )
    );

    const readyTime = performance.now() - readyStart;

    console.log("All orders queued for dispatch.");
    console.log("\nWaiting for background worker...");

    const dispatchStart = performance.now();
    const deadline = Date.now() + MAX_WAIT_MS;

    let assigned = 0;
    let statuses = [];

    while (Date.now() < deadline) {
      const results = await Promise.all(
        orderIds.map((id) => apiRequest(`/api/orders/${id}`))
      );

      statuses = results.map((result) => result.order.status);

      assigned = statuses.filter(
        (status) => status === "ASSIGNED"
      ).length;

      console.log(`Assigned: ${assigned}/${ORDER_COUNT}`);

      if (assigned === ORDER_COUNT) {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    const dispatchTime = performance.now() - dispatchStart;
    const totalTime = performance.now() - startTime;

    console.log("\n========== ORDER LOAD TEST RESULTS ==========");
    console.log(`Test riders:          ${RIDER_COUNT}`);
    console.log(`Orders created:       ${orderIds.length}`);
    console.log(`Orders assigned:      ${assigned}`);
    console.log(`Orders not assigned:  ${ORDER_COUNT - assigned}`);
    console.log(`Queue request time:   ${readyTime.toFixed(2)} ms`);
    console.log(`Dispatch wait time:   ${(dispatchTime / 1000).toFixed(2)} seconds`);
    console.log(`Total test time:      ${(totalTime / 1000).toFixed(2)} seconds`);
    console.log("Final order statuses:", statuses);
    console.log("==============================================");

    if (assigned !== ORDER_COUNT) {
      console.log("WARNING: Not all orders were assigned.");
    } else {
      console.log("SUCCESS: All test orders were assigned!");
    }
  } catch (error) {
    console.error("\nLoad test error:", error.message);
  } finally {
    try {
      await cleanup();
    } catch (error) {
      console.error("Cleanup error:", error.message);
    }

    await db.end();
  }
}

runTest();
