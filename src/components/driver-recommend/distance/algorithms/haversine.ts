import type { EtaAlgorithm } from '../types';

/**
 * Calculates the Haversine distance between two coordinates in km
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // Distance in km
}

export function calculateHaversineEta(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dist = calculateHaversineDistance(lat1, lon1, lat2, lon2);
  // Average speed of 30 km/h -> 2 minutes per km, plus 2 mins base overhead
  return parseFloat((dist * 2 + 2).toFixed(1));
}

export const haversineAlgorithm: EtaAlgorithm = {
  id: 'haversine',
  name: 'Haversine (Đường chim bay)',
  description: 'Tính khoảng cách đường thẳng giữa hai tọa độ địa lý.',
  isAsync: false,
  calculate: (lat1, lon1, lat2, lon2) =>
    calculateHaversineEta(lat1, lon1, lat2, lon2),
};
