export function haversineDistance(
  coords1: [number, number],
  coords2: [number, number]
): number {
  const [lon1, lat1] = coords1;
  const [lon2, lat2] = coords2;
  const R = 6371.0; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.asin(Math.sqrt(a));
  return R * c;
}

export function interpolateCoordinate(
  start: [number, number],
  end: [number, number],
  speedKmPerTick: number
): { coords: [number, number]; arrived: boolean; distanceTravelledKm: number } {
  const dist = haversineDistance(start, end);
  if (dist <= speedKmPerTick || dist === 0) {
    return { coords: end, arrived: true, distanceTravelledKm: dist };
  }
  const ratio = speedKmPerTick / dist;
  const lng = start[0] + (end[0] - start[0]) * ratio;
  const lat = start[1] + (end[1] - start[1]) * ratio;
  return {
    coords: [lng, lat],
    arrived: false,
    distanceTravelledKm: speedKmPerTick,
  };
}

// Seeded random number generator
export function seededRandom(state: { randomSeed: number }): number {
  state.randomSeed = (state.randomSeed * 1664525 + 1013904223) & 0xffffffff;
  return (state.randomSeed >>> 0) / 0xffffffff;
}
