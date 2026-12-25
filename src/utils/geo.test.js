const { distanceKm, estimateEtaMinutes } = require("./geo");

describe("geo utilities", () => {
  test("distance between same coordinates is zero", () => {
    expect(distanceKm(17.0, 82.0, 17.0, 82.0)).toBeCloseTo(0);
  });
  test("distance is symmetric and positive", () => {
    expect(distanceKm(17.0, 82.0, 17.1, 82.1)).toBeGreaterThan(0);
    expect(distanceKm(17.0, 82.0, 17.1, 82.1)).toBeCloseTo(distanceKm(17.1, 82.1, 17.0, 82.0));
  });
  test("ETA includes buffer and rounds up", () => {
    expect(estimateEtaMinutes(5, 20)).toBe(20);
  });
});
