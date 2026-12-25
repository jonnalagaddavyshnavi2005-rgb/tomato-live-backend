# Tomato Live - Order Dispatch & Live Tracking Backend

A modular Node.js backend demonstrating asynchronous order dispatch, rider capacity protection, location ingestion, and real-time order tracking.

## Features

- REST API for creating orders and riders.
- Dispatch jobs are queued with BullMQ; the HTTP request never searches for or assigns a rider.
- PostgreSQL transaction locks protect order assignment and rider capacity under concurrent workers.
- Nearest eligible rider selection uses Haversine distance in SQL.
- Riders are eligible only when their latest location ping is no older than 30 seconds.
- Rider location ingestion updates PostgreSQL and Redis GEO.
- Server-Sent Events (SSE) stream order status, rider assignment, and rider location events.
- Input validation, API key middleware, health endpoint, Docker Compose, and automated tests.

## Requirements

- Docker Desktop with Docker Compose, or:
  - Node.js 20+
  - PostgreSQL 16+
  - Redis 7+

## Run Locally with Docker

1. Copy `.env.example` to `.env`.

   Windows Command Prompt:
   ```cmd
   copy .env.example .env
   ```

   Linux/macOS:
   ```bash
   cp .env.example .env
   ```

2. Start the application:
   ```bash
   docker compose up --build
   ```

3. Check the API health:
   ```bash
   curl http://localhost:3000/health -H "x-api-key: local-dev-key"
   ```

4. All API endpoints, including the health endpoint, require the header:
   ```text
   x-api-key: local-dev-key
   ```

The Docker Compose configuration starts PostgreSQL, Redis, the API process, and a separate dispatch worker. The initial SQL migration is mounted into the PostgreSQL initialization directory.

## Run Without Docker

1. Start PostgreSQL and Redis.
2. Create a database and apply `migrations/001_init.sql`.
3. Copy the environment file:

   Windows Command Prompt:
   ```cmd
   copy .env.example .env
   ```

   Linux/macOS:
   ```bash
   cp .env.example .env
   ```

4. Update the database and Redis connection strings in `.env` to use `localhost` when running Node.js directly on your machine.

5. Install dependencies:
   ```bash
   npm install
   ```

6. Run the database migration:
   ```bash
   npm run db:migrate
   ```

7. Start the API in Terminal 1:
   ```bash
   npm run api
   ```

8. Start the dispatch worker in Terminal 2:
   ```bash
   npm run worker
   ```

9. Run automated tests:
   ```bash
   npm test
   ```

## API Quick Start

All `/api` endpoints require the `x-api-key` header.

### 1. Create a Rider

**Endpoint:** `POST /api/riders`

Example request:
```json
{
  "name": "Ravi",
  "phone": "9000000001",
  "maxCapacity": 12
}
```

### 2. Send Rider Location

**Endpoint:** `PUT /api/riders/RIDER_UUID/location`

Example request:
```json
{
  "latitude": 17.0001,
  "longitude": 82.2001
}
```

Send a location ping approximately every five seconds while the rider is active.

### 3. Create an Order

**Endpoint:** `POST /api/orders`

Example request:
```json
{
  "customerId": "customer-101",
  "restaurantId": "restaurant-12",
  "deliveryLatitude": 17.001,
  "deliveryLongitude": 82.201,
  "carryingWeight": 3
}
```

### 4. Mark Food Ready

**Endpoint:** `POST /api/orders/ORDER_UUID/ready`

Returns `202 Accepted` after enqueueing the dispatch job. The separate worker performs rider selection and assignment asynchronously.

### 5. Complete Delivery and Release Rider Capacity

**Endpoint:** `POST /api/orders/ORDER_UUID/delivered`

Marks the active assignment completed and releases the order weight from the rider's current load in a database transaction.

### 6. Get Order and Assignment Details

**Endpoint:** `GET /api/orders/ORDER_UUID`

### 7. Subscribe to Live Tracking Events

**Endpoint:** `GET /api/tracking/orders/ORDER_UUID/events`

Use an EventSource/SSE client to receive order status, rider assignment, and location updates.

Native browser `EventSource` does not support custom headers. A production customer-facing implementation should use authenticated cookies or short-lived signed stream tokens.

## Example cURL Commands

### Health Check

```bash
curl http://localhost:3000/health \
  -H 'x-api-key: local-dev-key'
```

### Create a Rider

```bash
curl -X POST http://localhost:3000/api/riders \
  -H 'content-type: application/json' \
  -H 'x-api-key: local-dev-key' \
  -d '{"name":"Ravi","maxCapacity":12}'
```

### Update Rider Location

```bash
curl -X PUT http://localhost:3000/api/riders/RIDER_UUID/location \
  -H 'content-type: application/json' \
  -H 'x-api-key: local-dev-key' \
  -d '{"latitude":17.0001,"longitude":82.2001}'
```

### Create an Order

```bash
curl -X POST http://localhost:3000/api/orders \
  -H 'content-type: application/json' \
  -H 'x-api-key: local-dev-key' \
  -d '{"customerId":"c-1","restaurantId":"r-1","deliveryLatitude":17.001,"deliveryLongitude":82.201,"carryingWeight":2}'
```

## Important Design Decisions

- `assignments.order_id` is UNIQUE, providing a database-level guarantee that an order cannot have two assignments.
- The dispatch worker locks the order row, then locks one eligible rider row using `FOR UPDATE SKIP LOCKED`.
- `current_load + order.carrying_weight <= max_capacity` is checked while selecting and updating a locked rider.
- A rider is marked unavailable when their remaining capacity is zero.
- The delivery completion endpoint releases the assigned order weight and marks the assignment completed.
- BullMQ retries transient failures with exponential backoff. A job that exhausts retries is retained for inspection; configure alerts and a dead-letter/reconciliation process for production.
- ETA is a straight-line-distance estimate plus a five-minute buffer. It is not road-network routing. A production ETA should use a routing provider and traffic data.
- Redis GEO is populated for spatial indexing, while the dispatch query currently ranks fresh rider coordinates in PostgreSQL to keep candidate selection and capacity locking in one transaction.

## Testing

The project includes automated tests using Jest.

Test coverage includes:

- Nearest eligible rider selection.
- Duplicate assignment prevention.
- Rider carrying capacity validation.
- Delivery completion and capacity release.
- Handling cases where no rider is available.
- Concurrent order dispatch without exceeding rider capacity.
- API validation and error handling.
- Geographical distance and ETA utility functions.

Run the test suite:

```bash
npm test -- --runInBand
```

## Performance Testing

The project includes scripts for basic API performance testing and order dispatch testing.

Run the API performance test:

```bash
node scripts/performance-test.js
```

Run the order dispatch test:

```bash
node scripts/order-load-test.js
```

These scripts provide local test results and are not a substitute for production-scale load testing.

## Limitations and Production Hardening

This is a runnable challenge implementation, not a claim of production certification.

Before production deployment, additional improvements should include:

- Proper customer, restaurant, and rider authentication and authorization.
- Rate limiting and request idempotency keys.
- Transactional outbox for reliable event publication.
- Robust delivery cancellation and capacity release workflows.
- Location replay protection.
- Observability, logging, metrics, and alerting.
- Database migration versioning.
- TLS and secure secrets management.
- Redis and PostgreSQL persistence and backups.
- Production-scale load testing.
- Road-routing and traffic-aware ETA estimation.

SSE is suitable for one-way live updates. WebSockets can be used if bidirectional real-time communication is required.
