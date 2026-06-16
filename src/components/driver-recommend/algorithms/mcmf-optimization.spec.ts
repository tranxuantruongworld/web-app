import { describe, it, expect } from 'vitest';
import * as h3 from 'h3-js';
import { mcmfAlgorithm } from './mcmf-optimization';
import type { DriverData, HexData } from '@/data/static-dataset';

describe('MCMF Optimization Algorithm', () => {
  // Center: Hanoi center coordinates
  const hanoiCenter = h3.latLngToCell(21.0285, 105.8542, 7);

  // Find neighboring hexes for test data using k=1 (immediate neighbors)
  // Distance from neighbors[0] (center) to neighbors[1] and neighbors[2] is exactly 1.
  const neighbors = h3.gridDisk(hanoiCenter, 1);
  const hex1 = neighbors[0] || hanoiCenter;
  const hex2 = neighbors[1] || hanoiCenter;
  const hex3 = neighbors[2] || hanoiCenter;

  const mockDrivers: DriverData[] = [
    {
      driver_id: 'DRV-001',
      name: 'Driver One',
      vehicle_type: 'car',
      coordinates: [105.8542, 21.0285],
      current_hex: hex1,
      idle_duration: 10,
      familiar_hexes: [hex2],
      status: 'ONLINE',
      l10m_order: 0, // Eligible
    },
    {
      driver_id: 'DRV-002',
      name: 'Driver Two',
      vehicle_type: 'car',
      coordinates: [105.8542, 21.0285],
      current_hex: hex3,
      idle_duration: 15,
      familiar_hexes: [],
      status: 'OFFLINE', // Ineligible status
      l10m_order: 0,
    },
    {
      driver_id: 'DRV-003',
      name: 'Driver Three',
      vehicle_type: 'car',
      coordinates: [105.8542, 21.0285],
      current_hex: hex1,
      idle_duration: 5,
      familiar_hexes: [],
      status: 'ONLINE',
      l10m_order: 1, // Ineligible due to recent order
    },
  ];

  const mockHexes: HexData[] = [
    {
      hex_id: hex1,
      opportunity_score: 50,
      demand_car: 5,
      supply_car: 5,
      capacity_car: 10,
      weather: 'sunny',
    },
    {
      hex_id: hex2,
      opportunity_score: 80,
      demand_car: 10,
      supply_car: 8,
      capacity_car: 15,
      weather: 'sunny',
    },
    {
      hex_id: hex3,
      opportunity_score: 70,
      demand_car: 8,
      supply_car: 7,
      capacity_car: 12,
      weather: 'sunny',
    },
  ];

  it('correctly filters eligible drivers', () => {
    const eligible = mcmfAlgorithm.getEligibleDrivers(mockDrivers);
    expect(eligible.length).toBe(1);
    expect(eligible[0]?.driver_id).toBe('DRV-001');
  });

  it('correctly filters eligible hexes within search radius, excluding current hex', () => {
    const eligibleHexes = mcmfAlgorithm.getEligibleHexes(
      mockDrivers[0]!,
      mockHexes
    );

    // Should exclude hex1 (driver's current hex)
    expect(
      eligibleHexes.some((h) => h.hex_id === mockDrivers[0]!.current_hex)
    ).toBe(false);
    expect(eligibleHexes.some((h) => h.hex_id === hex2)).toBe(true);
  });

  it('solves global assignment to prevent herding', () => {
    // Both drivers are at hex1 (center), both ONLINE and free (l10m_order = 0)
    const activeDrivers: DriverData[] = [
      {
        driver_id: 'DRV-A',
        name: 'Driver A',
        vehicle_type: 'car',
        coordinates: [105.8542, 21.0285],
        current_hex: hex1,
        idle_duration: 10,
        familiar_hexes: [],
        status: 'ONLINE',
        l10m_order: 0,
      },
      {
        driver_id: 'DRV-B',
        name: 'Driver B',
        vehicle_type: 'car',
        coordinates: [105.8542, 21.0285],
        current_hex: hex1,
        idle_duration: 15,
        familiar_hexes: [],
        status: 'ONLINE',
        l10m_order: 0,
      },
    ];

    // Hex 2 and Hex 3 both have unmet demand (gap = 1).
    // Opportunity scores are kept under 25 (e.g. 20 and 10) so capacity = max(1, gap + 0) = 1.
    // In a greedy solution, both drivers would choose Hex 2 (higher score).
    // In MCMF, Driver A is assigned to Hex 2, and Driver B is assigned to Hex 3 to optimize globally.
    const activeHexes: HexData[] = [
      {
        hex_id: hex2,
        opportunity_score: 20,
        demand_car: 5,
        supply_car: 4, // Gap = 1
        capacity_car: 10,
        weather: 'sunny',
      },
      {
        hex_id: hex3,
        opportunity_score: 10,
        demand_car: 5,
        supply_car: 4, // Gap = 1
        capacity_car: 10,
        weather: 'sunny',
      },
    ];

    const recommendations = mcmfAlgorithm.buildRecommendations(
      activeDrivers,
      activeHexes
    );

    // Both drivers should get matched to distinct hexes
    expect(recommendations.length).toBe(2);

    const matchedHexIds = recommendations.map((r) => r.targetHex.hex_id);

    // One goes to hex2, one goes to hex3
    expect(matchedHexIds).toContain(hex2);
    expect(matchedHexIds).toContain(hex3);

    // Ensure they don't herd to the same hex
    expect(matchedHexIds[0]).not.toBe(matchedHexIds[1]);
  });

  it('builds reason text with details', () => {
    const rec = {
      driver: mockDrivers[0]!,
      targetHex: mockHexes[1]!,
      score: 85,
      eta_min: 5.5,
    };
    const text = mcmfAlgorithm.buildReasonText(rec);
    expect(text).toContain('Phân phối Tối Ưu Toàn Cục');
    expect(text).toContain('Driver One');
    expect(text).toContain('Opportunity');
  });
});
