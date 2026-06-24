import type { EtaAlgorithm } from '../types';
import { calculateHaversineDistance } from './haversine';

export function calculateManhattanEta(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLatDist = calculateHaversineDistance(lat1, lon1, lat2, lon1);
  const dLonDist = calculateHaversineDistance(lat1, lon1, lat1, lon2);
  const dist = dLatDist + dLonDist;
  return parseFloat((dist * 2 + 2).toFixed(1));
}

export const manhattanAlgorithm: EtaAlgorithm = {
  id: 'manhattan',
  name: 'Manhattan (Đường bàn cờ)',
  description: 'Tính khoảng cách Manhattan dọc theo các trục tọa độ.',
  isAsync: false,
  calculate: (lat1, lon1, lat2, lon2) =>
    calculateManhattanEta(lat1, lon1, lat2, lon2),
};
