const express = require("express");
const { z } = require("zod");
const { createOrder, markOrderReady, getOrder, completeDelivery } = require("../services/orderService");
const router = express.Router();

const orderSchema = z.object({
  customerId: z.string().min(1),
  restaurantId: z.string().min(1),
  deliveryLatitude: z.number().min(-90).max(90),
  deliveryLongitude: z.number().min(-180).max(180),
  carryingWeight: z.number().positive()
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = orderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    const order = await createOrder(parsed.data);
    res.status(201).json({ order });
  } catch (err) { next(err); }
});

router.post("/:id/ready", async (req, res, next) => {
  try {
    const order = await markOrderReady(req.params.id);

    if (!order) {
      return res.status(404).json({ error: "ORDER_NOT_FOUND" });
    }

    if (order.status === "DELIVERED") {
      return res.status(409).json({
        error: "INVALID_ORDER_STATUS",
        message: "A delivered order cannot be marked READY again."
      });
    }

    res.status(202).json({
      message: "Order marked ready; dispatch queued.",
      order
    });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/delivered", async (req, res, next) => {
  try {
    const order = await completeDelivery(req.params.id);
    if (!order) return res.status(404).json({ error: "ORDER_NOT_FOUND" });
    res.json({ message: "Delivery completed and rider capacity released.", order });
  } catch (err) { next(err); }
});

router.get("/:id", async (req, res, next) => {
  try {
    const order = await getOrder(req.params.id);
    if (!order) return res.status(404).json({ error: "ORDER_NOT_FOUND" });
    res.json({ order });
  } catch (err) { next(err); }
});
module.exports = router;
