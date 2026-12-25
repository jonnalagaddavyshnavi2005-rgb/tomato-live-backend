const { dispatchQueue, connection } = require("../src/queue");
const request = require("supertest");
const app = require("../src/app");

describe("Tomato Live API", () => {
  const api = request(app);
  const headers = {
    "x-api-key": "local-dev-key"
  };

  test("GET /health should return API status", async () => {
    const response = await api
      .get("/health")
      .set(headers);

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.service).toBe("tomato-live-api");
  });

  test("POST /api/orders should reject invalid data", async () => {
    const response = await api
      .post("/api/orders")
      .set(headers)
      .send({
        customerId: "",
        restaurantId: "restaurant-12"
      });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  test("GET /api/orders/:id should return 404 for nonexistent order", async () => {
    const response = await api
      .get("/api/orders/00000000-0000-4000-8000-000000000000")
      .set(headers);

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("ORDER_NOT_FOUND");
  });
});
afterAll(async () => {
  await dispatchQueue.close();
  await connection.quit();
});
