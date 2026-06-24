/**
 * Demand Gap Prioritizer
 * ──────────────────────
 * Thuật toán ưu tiên điều hướng tài xế tới các vùng thiếu xe nhiều nhất
 * (chênh lệch demand_car - supply_car lớn nhất), lọc qua ngưỡng opportunity_score tối thiểu.
 *
 * Configurable parameters:
 *   - maxRing: Bán kính ring H3 tìm kiếm (1 - 6)
 *   - minOpportunity: Ngưỡng Opportunity Score tối thiểu để đề xuất (0 - 100)
 */

import * as h3 from 'h3-js';
import type { DriverData, HexData } from '@/data/static-dataset';
import type {
  RecommendationAlgorithm,
  HexRecommendation,
  AlgorithmConfig,
} from './index';
import { useDriverStore } from '@/stores/driver-store';
import { getResolvedEta } from '../distance/eta-calculator';

interface DemandGapConfig {
  maxRing: number;
  minOpportunity: number;
}

function parseConfig(config: AlgorithmConfig): DemandGapConfig {
  return {
    maxRing: typeof config.maxRing === 'number' ? config.maxRing : 3,
    minOpportunity:
      typeof config.minOpportunity === 'number' ? config.minOpportunity : 40,
  };
}

function getEligibleDrivers(drivers: DriverData[]): DriverData[] {
  // Chỉ tài xế ONLINE và không có order trong 10p gần nhất mới được khuyên dịch chuyển
  return drivers.filter((d) => d.status === 'ONLINE' && d.l10m_order === 0);
}

function getEligibleHexes(
  driver: DriverData,
  hexes: HexData[],
  maxRing: number,
  minOpportunity: number
): HexData[] {
  const reachable = new Set(h3.gridDisk(driver.current_hex, maxRing));
  return hexes.filter(
    (h) =>
      h.hex_id !== driver.current_hex &&
      reachable.has(h.hex_id) &&
      h.opportunity_score >= minOpportunity
  );
}

function scoreHex(hex: HexData, driver: DriverData): number {
  // Trọng số chính là chênh lệch cầu - cung
  const gap = hex.demand_car - hex.supply_car;
  const familiarBonus = driver.familiar_hexes.includes(hex.hex_id) ? 10 : 0;
  // Điểm composite score tập trung vào gap cung-cầu
  return gap * 20 + hex.opportunity_score * 0.3 + familiarBonus;
}

function buildRecommendations(
  drivers: DriverData[],
  hexes: HexData[],
  maxRing: number,
  minOpportunity: number
): HexRecommendation[] {
  const eligibleDrivers = getEligibleDrivers(drivers);
  return eligibleDrivers.flatMap((driver) => {
    const candidates = getEligibleHexes(driver, hexes, maxRing, minOpportunity);
    if (candidates.length === 0) return [];

    const best = candidates.reduce(
      (prev, curr) =>
        scoreHex(curr, driver) > scoreHex(prev, driver) ? curr : prev,
      candidates[0]!
    );

    const { etaMethod, etaCache } = useDriverStore.getState();
    const eta_min = getResolvedEta(
      driver.driver_id,
      driver.coordinates,
      best.hex_id,
      etaMethod,
      etaCache
    );

    return [
      {
        driver,
        targetHex: best,
        score: Math.round(scoreHex(best, driver)),
        eta_min,
      },
    ];
  });
}

function buildReasonText(
  rec: HexRecommendation,
  maxRing: number,
  minOpportunity: number
): string {
  const { driver, targetHex, score, eta_min } = rec;
  const gap = targetHex.demand_car - targetHex.supply_car;
  const isFamiliar = driver.familiar_hexes.includes(targetHex.hex_id);
  const ringDist = h3.gridDistance(driver.current_hex, targetHex.hex_id);

  return (
    `🤖 **Phân tích của thuật toán Demand Gap Prioritizer**\n\n` +
    `Tài xế **${driver.name}** đang rảnh rỗi và cần được di chuyển tới vùng thiếu hụt phương tiện.\n\n` +
    `🔥 **Lý do lựa chọn:** Hex **${targetHex.hex_id}** đang có khoảng trống cung-cầu lớn:\n` +
    `* Nhu cầu đặt xe: **${targetHex.demand_car}** chuyến\n` +
    `* Xe sẵn sàng tại khu vực: **${targetHex.supply_car}** xe\n` +
    `* Chênh lệch (Thiếu hụt): **+${gap}** xe\n\n` +
    `📍 **Khoảng cách:** Cách vị trí hiện tại của tài xế **${ringDist} ring** (ETA khoảng ~${eta_min} phút).\n` +
    `🎯 **Điều kiện lọc:** Đạt điểm Opportunity Score **${targetHex.opportunity_score}/100** (yêu cầu tối thiểu là ${minOpportunity}).\n\n` +
    `${isFamiliar ? `🗺️ **Kinh nghiệm:** Đây là vùng hoạt động quen thuộc của tài xế, tối ưu hóa khả năng đón khách.\n\n` : ''}` +
    `🏆 **Điểm xếp hạng:** **${score}** (tập trung tối đa vào giải quyết chênh lệch cung-cầu).`
  );
}

function createDemandGapAlgorithm(
  configVal: DemandGapConfig
): RecommendationAlgorithm {
  const { maxRing, minOpportunity } = configVal;
  return {
    id: 'demand-gap',
    name: 'Demand-Supply Gap Prioritizer',
    description:
      'Tập trung tối đa vào việc điều phối xe tới các vùng thiếu hụt phương tiện (chênh lệch cầu - cung lớn nhất).',
    configSchema: [
      {
        type: 'slider',
        id: 'maxRing',
        label: 'Bán kính H3 (maxRing)',
        description: 'Phạm vi vòng tròn tìm kiếm xung quanh vị trí tài xế.',
        min: 1,
        max: 6,
        step: 1,
        defaultValue: 3,
      },
      {
        type: 'slider',
        id: 'minOpportunity',
        label: 'Opportunity tối thiểu',
        description:
          'Chỉ đề xuất các hex có điểm cơ hội (Opportunity Score) lớn hơn hoặc bằng giá trị này.',
        min: 0,
        max: 100,
        step: 5,
        defaultValue: 40,
      },
    ],
    config: { maxRing, minOpportunity },
    withConfig: (newConfig) => createDemandGapAlgorithm(parseConfig(newConfig)),
    getEligibleDrivers,
    getEligibleHexes: (driver, hexes) =>
      getEligibleHexes(driver, hexes, maxRing, minOpportunity),
    buildRecommendations: (drivers, hexes) =>
      buildRecommendations(drivers, hexes, maxRing, minOpportunity),
    buildReasonText: (rec) => buildReasonText(rec, maxRing, minOpportunity),
  };
}

export const demandGapAlgorithm = createDemandGapAlgorithm({
  maxRing: 3,
  minOpportunity: 40,
});
