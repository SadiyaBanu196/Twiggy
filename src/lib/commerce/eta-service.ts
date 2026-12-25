export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Deterministic centroids for the 6 supported Twiggy cities,
 * used when a user profile or eval token specifies a city without exact lat/lng.
 */
export const CITY_CENTROIDS: Record<string, Coordinates> = {
  Bengaluru: { lat: 12.96801, lng: 77.5871 },
  Mumbai: { lat: 19.05897, lng: 72.87822 },
  Delhi: { lat: 28.62248, lng: 77.21457 },
  Hyderabad: { lat: 17.38923, lng: 78.48036 },
  Pune: { lat: 18.51159, lng: 73.87447 },
  Chennai: { lat: 13.06893, lng: 80.27467 },
};

export function resolveUserCoordinates(
  city: string,
  lat?: number | null,
  lng?: number | null
): Coordinates {
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return { lat, lng };
  }

  const matchedCity = Object.keys(CITY_CENTROIDS).find(
    (c) => c.toLowerCase() === city.trim().toLowerCase()
  );
  return matchedCity ? CITY_CENTROIDS[matchedCity] : CITY_CENTROIDS.Bengaluru;
}

/**
 * Haversine distance in kilometers.
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Number((R * c).toFixed(2));
}

/**
 * Deterministic delivery ETA model:
 * - Road distance = Haversine distance * 1.35 urban tortuosity factor
 * - Urban courier speed = 24 km/h (2.5 minutes per road km)
 * - Dispatch & pickup buffer = 4 minutes (minimum 5 minutes travel time)
 * - Total ETA = prepMinutes + travelMinutes
 */
export function calculateDeliveryEta(
  restaurantCoords: Coordinates,
  userCoords: Coordinates,
  prepMinutes: number
): { distanceKm: number; travelMinutes: number; etaMinutes: number } {
  const distanceKm = haversineDistanceKm(restaurantCoords, userCoords);
  const travelMinutes = Math.max(5, Math.round(distanceKm * 1.35 * 2.5 + 4));
  const etaMinutes = Math.max(1, Math.round(prepMinutes)) + travelMinutes;

  return { distanceKm, travelMinutes, etaMinutes };
}
