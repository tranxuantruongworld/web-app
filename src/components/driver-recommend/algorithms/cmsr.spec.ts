import { describe, it, expect } from 'vitest';
import * as h3 from 'h3-js';
import { cmsrAlgorithm } from './cmsr';
import type { CoordinatedHexRecommendation } from './cmsr';
import type { DriverData, HexData } from '@/data/static-dataset';

describe('CMSR Optimization Algorithm', () => {
  // Center: Hanoi center coordinates
  const hanoiCenter = h3.latLngToCell(21.0285, 105.8542, 7);

  // Find neighboring hexes for test data using k=1 (immediate neighbors)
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
      status: 'OFFLINE', // Ineligible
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
      l10m_order: 1, // Ineligible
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
    const eligible = cmsrAlgorithm.getEligibleDrivers(mockDrivers);
    expect(eligible.length).toBe(1);
    expect(eligible[0]?.driver_id).toBe('DRV-001');
  });

  it('correctly filters eligible hexes within search radius, excluding current hex', () => {
    const eligibleHexes = cmsrAlgorithm.getEligibleHexes(
      mockDrivers[0]!,
      mockHexes
    );

    expect(
      eligibleHexes.some((h) => h.hex_id === mockDrivers[0]!.current_hex)
    ).toBe(false);
    expect(eligibleHexes.some((h) => h.hex_id === hex2)).toBe(true);
  });

  it('generates collective route recommendations successfully', () => {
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

    const activeHexes: HexData[] = [
      {
        hex_id: hex2,
        opportunity_score: 90,
        demand_car: 15,
        supply_car: 5,
        capacity_car: 20,
        weather: 'sunny',
      },
      {
        hex_id: hex3,
        opportunity_score: 70,
        demand_car: 12,
        supply_car: 6,
        capacity_car: 15,
        weather: 'sunny',
      },
    ];

    const recommendations = cmsrAlgorithm.buildRecommendations(
      activeDrivers,
      activeHexes
    );

    expect(recommendations.length).toBe(2);

    const firstRec = recommendations[0] as CoordinatedHexRecommendation;
    expect(firstRec).toHaveProperty('route');
    expect(firstRec.route?.length).toBeLessThanOrEqual(2);

    const matchedHexIds = recommendations.map((r) => r.targetHex.hex_id);
    expect(matchedHexIds).toContain(hex2);
    expect(matchedHexIds).toContain(hex3);
  });

  it('builds reason text with details', () => {
    const rec: CoordinatedHexRecommendation = {
      driver: mockDrivers[0]!,
      targetHex: mockHexes[1]!,
      score: 85,
      eta_min: 5.5,
      route: [hex2, hex3],
    };
    const text = cmsrAlgorithm.buildReasonText(rec);
    expect(text).toContain('Đề xuất Tuyến đường Đa tác nhân');
    expect(text).toContain('Driver One');
    expect(text).toContain(hex2);
    expect(text).toContain(hex3);
  });
});
