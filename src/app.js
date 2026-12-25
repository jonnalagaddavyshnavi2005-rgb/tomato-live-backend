const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const apiKey = require("./middleware/apiKey");
const orders = require("./routes/orders");
const riders = require("./routes/riders");
const tracking = require("./routes/tracking");

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(apiKey);
app.get("/health", (_req, res) => res.json({ status: "ok", service: "tomato-live-api" }));
app.use("/api/orders", orders);
app.use("/api/riders", riders);
app.use("/api/tracking", tracking);
app.use((req, res) => res.status(404).json({ error: "NOT_FOUND", path: req.path }));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({
    error: err.status ? "REQUEST_FAILED" : "INTERNAL_SERVER_ERROR",
    message: err.status ? err.message : "An unexpected error occurred."
  });
});
module.exports = app;
