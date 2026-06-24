import * as h3 from 'h3-js';
import { ETA_REGISTRY } from './registry';
import { calculateHaversineEta } from './algorithms/haversine';

export { type EtaAlgorithm } from './types';
export {
  calculateHaversineDistance,
  calculateHaversineEta,
  haversineAlgorithm,
} from './algorithms/haversine';
export {
  calculateManhattanEta,
  manhattanAlgorithm,
} from './algorithms/manhattan';
export { fetchValhallaEta, valhallaAlgorithm } from './algorithms/valhalla';
export { ETA_REGISTRY } from './registry';

/**
 * Resolves ETA between driver and target hex using registry and cache.
 * If cached, returns cached value.
 * Otherwise, calculates synchronously (using haversine if active is async and not cached).
 */
export function getResolvedEta(
  driverId: string,
  driverCoords: [number, number], // [lng, lat]
  targetHex: string,
  etaMethod: string,
  etaCache: Record<string, number>
): number {
  const cacheKey = `${driverId}_${targetHex}`;
  if (etaCache[cacheKey] !== undefined) {
    return etaCache[cacheKey]!;
  }

  const activeAlgo =
    ETA_REGISTRY.find((a) => a.id === etaMethod) ?? ETA_REGISTRY[0]!;
  const [lng1, lat1] = driverCoords;
  const [lat2, lng2] = h3.cellToLatLng(targetHex);

  if (activeAlgo.isAsync) {
    // Return fast fallback (Haversine) while async fetching runs in background
    return calculateHaversineEta(lat1, lng1, lat2, lng2);
  }

  // Calculate synchronously
  const result = activeAlgo.calculate(lat1, lng1, lat2, lng2);
  return typeof result === 'number'
    ? result
    : calculateHaversineEta(lat1, lng1, lat2, lng2);
}

/**
 * Resolves ETA between hex and hex (e.g. for routes in CMSR).
 */
export function getHexToHexEta(
  hex1: string,
  hex2: string,
  etaMethod: string,
  etaCache: Record<string, number>
): number {
  const cacheKey = `${hex1}_${hex2}`;
  if (etaCache[cacheKey] !== undefined) {
    return etaCache[cacheKey]!;
  }

  const activeAlgo =
    ETA_REGISTRY.find((a) => a.id === etaMethod) ?? ETA_REGISTRY[0]!;
  const [lat1, lng1] = h3.cellToLatLng(hex1);
  const [lat2, lng2] = h3.cellToLatLng(hex2);

  if (activeAlgo.isAsync) {
    // Return fast fallback
    return calculateHaversineEta(lat1, lng1, lat2, lng2);
  }

  const result = activeAlgo.calculate(lat1, lng1, lat2, lng2);
  return typeof result === 'number'
    ? result
    : calculateHaversineEta(lat1, lng1, lat2, lng2);
}
