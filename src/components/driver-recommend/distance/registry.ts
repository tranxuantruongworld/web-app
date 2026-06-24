import type { EtaAlgorithm } from './types';
import { haversineAlgorithm } from './algorithms/haversine';
import { valhallaAlgorithm } from './algorithms/valhalla';
import { manhattanAlgorithm } from './algorithms/manhattan';

export const ETA_REGISTRY: EtaAlgorithm[] = [
  haversineAlgorithm,
  valhallaAlgorithm,
  manhattanAlgorithm,
];

export const DEFAULT_ETA_ALGORITHM_ID = haversineAlgorithm.id;
