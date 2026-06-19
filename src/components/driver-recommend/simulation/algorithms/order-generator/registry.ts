import type { OrderGeneratorAlgorithm } from './index';
import { poissonGenerator } from './poisson-generator';
import { hotspotGenerator } from './hotspot-generator';

export const ORDER_GENERATOR_REGISTRY: OrderGeneratorAlgorithm[] = [
  poissonGenerator,
  hotspotGenerator,
];

export const DEFAULT_ORDER_GENERATOR_ID = poissonGenerator.id;
