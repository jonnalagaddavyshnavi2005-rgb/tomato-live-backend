
const express = require("express");
const IORedis = require("ioredis");
const { redisUrl } = require("../config");
const { getOrder } = require("../services/orderService");

const router = express.Router();

// SSE stream: GET /api/tracking/orders/:id/events
router.get("/orders/:id/events", async (req, res, next) => {
  let subscriber;
  let heartbeat;

  try {
    const orderId = req.params.id;
    const channel = `order:${orderId}`;

    // Create a separate Redis subscriber.
    subscriber = new IORedis(redisUrl, {
      maxRetriesPerRequest: null
    });

    let snapshotSent = false;
    const pendingMessages = [];

    // Listen for live Redis messages.
    subscriber.on("message", (receivedChannel, message) => {
      if (receivedChannel !== channel || res.writableEnded) return;

      if (!snapshotSent) {
        pendingMessages.push(message);
        return;
      }

      res.write(`data: ${message}\n\n`);
    });

    // Subscribe before sending the initial snapshot.
    await subscriber.subscribe(channel);

    const order = await getOrder(orderId);

    if (!order) {
      await subscriber.unsubscribe(channel);
      subscriber.disconnect();
      subscriber = null;
      return res.status(404).json({ error: "ORDER_NOT_FOUND" });
    }

    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });

    res.flushHeaders?.();

    // Send initial order information.
    res.write(
      `event: snapshot\ndata: ${JSON.stringify({ order })}\n\n`
    );

    snapshotSent = true;

    // Send messages received while the snapshot was being prepared.
    for (const message of pendingMessages) {
      if (!res.writableEnded) {
        res.write(`data: ${message}\n\n`);
      }
    }

    heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": heartbeat\n\n");
      }
    }, 15000);

    // Clean up when the client disconnects.
    res.on("close", async () => {
      clearInterval(heartbeat);

      if (subscriber) {
        await subscriber.unsubscribe(channel).catch(() => {});
        subscriber.disconnect();
        subscriber = null;
      }
    });

  } catch (err) {
    clearInterval(heartbeat);

    if (subscriber) {
      subscriber.disconnect();
      subscriber = null;
    }

    if (res.headersSent) {
      res.end();
      return;
    }

    next(err);
  }
});

module.exports = router;
