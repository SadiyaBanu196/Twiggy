export function formatInrFromPaise(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toFixed(paise % 100 === 0 ? 0 : 2)}`;
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

export function calculateTaxPaise(subtotalPaise: number): number {
  // 5% GST rounded to nearest paisa using integer arithmetic
  return Math.round((subtotalPaise * 5) / 100);
}

export function calculateDeliveryFeePaise(distanceKm: number): number {
  // Deterministic distance-based fee: ₹20 base + ₹4/km above 2km, capped at ₹60
  const extraKm = Math.max(0, Math.ceil(distanceKm - 2));
  return Math.min(6000, 2000 + extraKm * 400);
}
