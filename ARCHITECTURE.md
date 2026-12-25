# Tomato Live - Architecture and Engineering Decisions

## 1. System Overview

Tomato Live is a food order dispatch and live tracking backend designed to assign nearby delivery riders to ready orders while protecting rider carrying capacity and preventing duplicate assignments.

The application uses asynchronous job processing, PostgreSQL transactions, Redis, and Server-Sent Events (SSE).

## 2. Technology Stack

- **Runtime:** Node.js
- **Backend Framework:** Express.js
- **Database:** PostgreSQL
- **Queue Processing:** BullMQ
- **Message Broker and Geospatial Index:** Redis
- **Real-Time Communication:** Server-Sent Events (SSE)
- **Validation:** Zod
- **Testing:** Jest and Supertest
- **Containerization:** Docker and Docker Compose

## 3. Runtime Modules

- **HTTP API** (`src/server.js`, `src/routes`): Validates input and exposes order, rider, and tracking resources.
- **Order Service** (`src/services/orderService.js`): Persists orders. Mark-ready changes the state and enqueues a BullMQ job; it does not perform rider dispatch.
- **Dispatch Worker** (`src/worker.js`): Consumes jobs independently with bounded concurrency and retry/backoff.
- **Dispatch Service** (`src/services/dispatchService.js`): Performs transactional rider selection and assignment.
- **Rider Service** (`src/services/riderService.js`): Persists the latest coordinates, updates Redis GEO, and publishes events for active orders.
- **Realtime Gateway** (`src/routes/tracking.js`): Provides an SSE endpoint that subscribes to a Redis Pub/Sub channel for an order.

## 4. High-Level Architecture

```text
Restaurant / Customer / Rider
             |
             v
        Express API
             |
       +-----+------+
       |            |
       v            v
   PostgreSQL    Redis GEO
       |
       | Order marked READY
       v
    BullMQ Queue
       |
       v
  Dispatch Worker
       |
       v
  Dispatch Service
       |
       v
 PostgreSQL Transaction
       |
       +----> Rider Assignment
       |
       +----> Order Status Update
       |
       v
   Redis Pub/Sub
       |
       v
     SSE Gateway
       |
       v
 Customer Live Tracking
```

Redis GEO stores rider location indexes, while the current dispatch implementation ranks fresh rider coordinates directly in PostgreSQL so candidate selection and capacity locking happen in one transaction.

## 5. Dispatch Sequence

1. Restaurant calls `POST /api/orders/:id/ready`.
2. API changes the order state to `READY` and enqueues a `dispatch-order` job.
3. The independent worker receives the job.
4. Worker starts a PostgreSQL transaction and locks the order using `FOR UPDATE`.
5. Existing assignment is checked to prevent duplicate dispatch.
6. It selects the closest rider who:
   - Is available.
   - Has sufficient remaining capacity.
   - Has a location ping no older than 30 seconds.
7. The candidate rider row is locked using `FOR UPDATE SKIP LOCKED`.
8. The worker increments rider load, inserts the unique assignment, and changes order status to `ASSIGNED` in the same transaction.
9. After the database transaction commits, an event is published to Redis for SSE subscribers.

## 6. Correctness and Concurrency

- `UNIQUE(assignments.order_id)` is the final database invariant against duplicate assignments.
- The order row lock serializes duplicate jobs for the same order.
- Rider row locking prevents concurrent orders from oversubscribing the same rider.
- Capacity is stored as numeric weight units. API clients must use one consistent unit, such as kilograms.
- `SKIP LOCKED` avoids multiple workers blocking on the same rider candidate.
- A worker can return `NO_RIDER_AVAILABLE`, allowing BullMQ to retry with exponential backoff.

## 7. Rider Location and Live Tracking

Riders send location updates approximately every five seconds.

The location update flow:

1. Rider sends latitude and longitude to the location API.
2. The API validates the coordinates.
3. Latest coordinates and update time are saved in PostgreSQL.
4. Rider location is updated in Redis GEO.
5. Events are published through Redis Pub/Sub for active orders.
6. SSE subscribers receive rider location and order status updates.

The dispatch service considers only rider locations updated within the last 30 seconds.

## 8. Order Delivery Completion

When a delivery is completed:

1. The order row is locked in a PostgreSQL transaction.
2. The active assignment is retrieved and locked.
3. Assigned order weight is released from the rider's current load.
4. The assignment status changes to `COMPLETED`.
5. The order status changes to `DELIVERED`.
6. The transaction commits.
7. An order-delivered event is published for tracking subscribers.

This keeps order completion and rider capacity release consistent within the database transaction.

## 9. Scale Considerations

The target workload of 50,000 orders per day averages approximately 0.58 orders per second, although meal-time peaks can be significantly higher.

The architecture supports scaling through:

- Asynchronous queue-based dispatch to absorb bursts.
- Independent worker concurrency configuration.
- Multiple API replicas.
- PostgreSQL indexes for status and availability filtering.
- Redis for location indexing and event distribution.

For larger city-scale geospatial workloads, PostGIS or Redis GEO can preselect a bounded candidate set, followed by capacity validation and row locking in PostgreSQL.

High-volume location history can be partitioned separately if historical tracking is required. This starter stores only the latest rider position.

The architecture describes scalability considerations; production-scale capacity must be validated through load testing and infrastructure benchmarking.

## 10. Reliability and Production Improvements

The order state update and Redis enqueue are two separate operations. A process crash between them can leave a `READY` order without a dispatch job.

A transactional outbox table and relay worker can close this reliability gap.

Similarly, event publication after a database commit can fail. Durable event delivery should also use an outbox or equivalent reliable messaging mechanism.

Other production improvements include:

- Authentication and authorization for customers, restaurants, and riders.
- API rate limiting and request idempotency.
- Location replay protection.
- Monitoring, logging, metrics, and alerts.
- Database migration versioning and backups.
- TLS and secure secrets management.
- Reliable retry exhaustion handling and job reconciliation.
- Production-scale load testing.

The current implementation intentionally keeps the challenge code modular and documents these trade-offs.

## 11. ETA Estimation

The current ETA calculation uses:

- Haversine straight-line distance.
- Configured average rider speed.
- An additional five-minute buffer.

The estimate is deterministic and testable but does not account for road networks, traffic, or rider route progress.

A production implementation should integrate a road-routing provider and traffic data for more accurate customer-facing ETAs.

## 12. Testing

Automated tests cover:

- Nearest eligible rider selection.
- Duplicate assignment prevention.
- Rider capacity enforcement.
- Delivery completion and capacity release.
- No-rider-available scenarios.
- Concurrent order dispatch.
- API validation and error handling.
- Geographical distance and ETA calculations.

Run the tests with:

```bash
npm test -- --runInBand
```

Additional scripts provide basic API performance and order dispatch testing.