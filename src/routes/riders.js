const express = require("express");
const { z } = require("zod");
const { createRider, updateLocation } = require("../services/riderService");
const pool = require("../db/pool");
const router = express.Router();

router.post("/", async (req, res, next) => {
  try {
    const schema = z.object({
      name: z.string().min(1), phone: z.string().optional(),
      maxCapacity: z.number().positive()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    const rider = await createRider(parsed.data);
    res.status(201).json({ rider });
  } catch (err) { next(err); }
});

router.put("/:id/location", async (req, res, next) => {
  try {
    const schema = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
    const rider = await updateLocation(req.params.id, parsed.data.latitude, parsed.data.longitude);
    if (!rider) return res.status(404).json({ error: "RIDER_NOT_FOUND" });
    res.json({ rider });
  } catch (err) { next(err); }
});

router.get("/", async (_req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id,name,max_capacity,current_load,is_available,latitude,longitude,location_updated_at
       FROM riders ORDER BY created_at DESC LIMIT 100`
    );
    res.json({ riders: result.rows });
  } catch (err) { next(err); }
});
module.exports = router;
