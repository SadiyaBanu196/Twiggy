import { describe, it, expect } from "vitest";
import {
  calculateDeliveryEta,
  haversineDistanceKm,
  resolveUserCoordinates,
} from "@/lib/commerce/eta-service";

describe("Delivery ETA calculation", () => {
  it("computes deterministic Haversine distance and ETA from prep + travel", () => {
    const userCoords = resolveUserCoordinates("Bengaluru");
    const restCoords = { lat: 13.04221, lng: 77.61355 }; // R001
    const dist = haversineDistanceKm(restCoords, userCoords);
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(15);

    const eta = calculateDeliveryEta(restCoords, userCoords, 10);
    expect(eta.etaMinutes).toBe(10 + eta.travelMinutes);
    expect(eta.travelMinutes).toBeGreaterThanOrEqual(5);
  });

  it("never returns identical hardcoded ETAs across different distances", () => {
    const user = { lat: 12.9716, lng: 77.5946 };
    const near = calculateDeliveryEta({ lat: 12.975, lng: 77.598 }, user, 15);
    const far = calculateDeliveryEta({ lat: 13.09, lng: 77.7 }, user, 15);
    expect(far.etaMinutes).toBeGreaterThan(near.etaMinutes);
  });
});
