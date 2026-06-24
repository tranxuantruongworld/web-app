import { describe, it, expect } from 'vitest';
import {
  ETA_REGISTRY,
  calculateHaversineEta,
  calculateManhattanEta,
  getResolvedEta,
  getHexToHexEta,
} from './eta-calculator';
import { haversineAlgorithm } from './algorithms/haversine';
import { manhattanAlgorithm } from './algorithms/manhattan';
import { valhallaAlgorithm } from './algorithms/valhalla';
import { DEFAULT_ETA_ALGORITHM_ID } from './registry';

describe('ETA Calculator Registry', () => {
  it('should register haversine, valhalla, and manhattan algorithms', () => {
    expect(ETA_REGISTRY.length).toBe(3);
    expect(ETA_REGISTRY.find((a) => a.id === 'haversine')).toBeDefined();
    expect(ETA_REGISTRY.find((a) => a.id === 'valhalla')).toBeDefined();
    expect(ETA_REGISTRY.find((a) => a.id === 'manhattan')).toBeDefined();
  });

  it('should have correct default algorithm id', () => {
    expect(DEFAULT_ETA_ALGORITHM_ID).toBe('haversine');
  });

  it('should expose independent algorithm objects', () => {
    expect(haversineAlgorithm.id).toBe('haversine');
    expect(manhattanAlgorithm.id).toBe('manhattan');
    expect(valhallaAlgorithm.id).toBe('valhalla');
  });

  it('should calculate haversine ETA correctly', () => {
    // Coords for Hanoi area
    const lat1 = 21.0285;
    const lon1 = 105.8542;
    const lat2 = 21.0335;
    const lon2 = 105.8592;

    const eta = calculateHaversineEta(lat1, lon1, lat2, lon2);
    expect(eta).toBeGreaterThan(2); // base overhead + distance
  });

  it('should calculate manhattan ETA correctly', () => {
    const lat1 = 21.0285;
    const lon1 = 105.8542;
    const lat2 = 21.0335;
    const lon2 = 105.8592;

    const haversineEta = calculateHaversineEta(lat1, lon1, lat2, lon2);
    const manhattanEta = calculateManhattanEta(lat1, lon1, lat2, lon2);
    expect(manhattanEta).toBeGreaterThanOrEqual(haversineEta);
  });

  it('should resolve ETA using cached values when available', () => {
    const driverId = 'DRV-001';
    const targetHex = '8730814b1ffffff';
    const cache = { [`${driverId}_${targetHex}`]: 4.5 };

    const resolved = getResolvedEta(
      driverId,
      [105.8542, 21.0285],
      targetHex,
      'haversine',
      cache
    );
    expect(resolved).toBe(4.5);
  });

  it('should resolve hex-to-hex ETA using cached values when available', () => {
    const hex1 = '8730814b1ffffff';
    const hex2 = '8730814b3ffffff';
    const cache = { [`${hex1}_${hex2}`]: 6.2 };

    const resolved = getHexToHexEta(hex1, hex2, 'haversine', cache);
    expect(resolved).toBe(6.2);
  });
});
