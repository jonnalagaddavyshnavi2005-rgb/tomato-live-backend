const { apiKey } = require("../config");

module.exports = function apiKeyMiddleware(req, res, next) {
  // Health endpoint is intentionally public. Use a real identity provider in production.
  if (req.path === "/health") return next();
  if (req.get("x-api-key") !== apiKey) {
    return res.status(401).json({ error: "UNAUTHORIZED", message: "A valid x-api-key header is required." });
  }
  next();
};
