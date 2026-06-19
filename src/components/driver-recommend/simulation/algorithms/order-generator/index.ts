import type { HexData } from '@/data/static-dataset';
import type { SimOrder, SimulationConfig } from '@/stores/simulation-store';

export interface OrderGeneratorContext {
  currentTick: number;
  config: SimulationConfig;
  totalOrdersGenerated: number;
  hexes: HexData[];
  weather: 'sunny' | 'light_rain' | 'heavy_rain';
  randomSeed: number;
}

export interface OrderGeneratorResult {
  orders: SimOrder[];
  updatedRandomSeed: number;
}

export interface OrderGeneratorAlgorithm {
  id: string;
  name: string;
  description: string;
  generateOrders: (context: OrderGeneratorContext) => OrderGeneratorResult;
}
