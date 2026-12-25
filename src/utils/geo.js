// Haversine distance in kilometres between two latitude/longitude pairs.
function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (degrees) => degrees * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function estimateEtaMinutes(distance, speedKmph) {
  if (!Number.isFinite(distance) || distance < 0 || speedKmph <= 0) {
    throw new Error("Distance and speed must be valid positive numbers.");
  }
  // Add a small 5-minute preparation/traffic buffer. This is an estimate, not a routing-engine ETA.
  return Math.max(1, Math.ceil((distance / speedKmph) * 60 + 5));
}
module.exports = { distanceKm, estimateEtaMinutes };
