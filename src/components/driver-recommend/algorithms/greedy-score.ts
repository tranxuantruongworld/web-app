/**
 * Greedy Score Maximizer
 * ─────────────────────
 * Với mỗi tài xế đủ điều kiện, chọn hex có composite score cao nhất
 * trong bán kính ring H3 cho phép (tham lam, không phối hợp đa tác nhân).
 *
 * Score:
 *   opportunity_score × 0.6
 *   + (demand_car − supply_car) × 0.8
 *   + 15 nếu hex quen thuộc
 *   −5/+5 theo thời tiết
 *
 * Config:
 *   maxRing — bán kính gridDisk H3 (1–6), mặc định 3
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
// NOTE: Do NOT import from './registry' — circular dependency.

// ─── Factory ──────────────────────────────────────────────────────────────────

interface GreedyConfig {
  maxRing: number;
}

function parseConfig(config: AlgorithmConfig): GreedyConfig {
  return {
    maxRing: typeof config.maxRing === 'number' ? config.maxRing : 3,
  };
}

// ─── Eligible drivers ─────────────────────────────────────────────────────────

function getEligibleDrivers(drivers: DriverData[]): DriverData[] {
  return drivers.filter((d) => d.status === 'ONLINE' && d.l10m_order === 0);
}

// ─── Eligible hexes ───────────────────────────────────────────────────────────

function getEligibleHexes(
  driver: DriverData,
  hexes: HexData[],
  maxRing: number
): HexData[] {
  const reachable = new Set(h3.gridDisk(driver.current_hex, maxRing));
  return hexes.filter(
    (h) => h.hex_id !== driver.current_hex && reachable.has(h.hex_id)
  );
}

// ─── Scoring ──────────────────────────────────────────────────────────────────

function scoreHex(hex: HexData, driver: DriverData): number {
  const demandSupplyGap = hex.demand_car - hex.supply_car;
  const familiarBonus = driver.familiar_hexes.includes(hex.hex_id) ? 15 : 0;
  const weatherPenalty =
    hex.weather === 'heavy_rain' ? -5 : hex.weather === 'light_rain' ? 5 : 0;
  return (
    hex.opportunity_score * 0.6 +
    demandSupplyGap * 0.8 +
    familiarBonus +
    weatherPenalty
  );
}

// ─── Build recommendations ────────────────────────────────────────────────────

function buildRecommendations(
  drivers: DriverData[],
  hexes: HexData[],
  maxRing: number
): HexRecommendation[] {
  const eligible = getEligibleDrivers(drivers);
  return eligible.flatMap((driver) => {
    const candidates = getEligibleHexes(driver, hexes, maxRing);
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

// ─── Reason text ──────────────────────────────────────────────────────────────

function buildReasonText(rec: HexRecommendation, maxRing: number): string {
  const { driver, targetHex, score, eta_min } = rec;
  const isFamiliar = driver.familiar_hexes.includes(targetHex.hex_id);
  const weatherLabel =
    targetHex.weather === 'heavy_rain'
      ? 'mưa lớn (tăng nhu cầu +25%)'
      : targetHex.weather === 'light_rain'
        ? 'mưa nhẹ (tăng nhu cầu +12%)'
        : 'thời tiết tốt';
  const gap = targetHex.demand_car - targetHex.supply_car;
  const ringDist = h3.gridDistance(driver.current_hex, targetHex.hex_id);

  return (
    `🤖 **Phân tích cho tài xế ${driver.name}**\n\n` +
    `Tài xế hiện tại **ONLINE** và chưa có chuyến đi nào trong 10 phút qua (l10m_order = 0). ` +
    `Đây là thời điểm lý tưởng để tái định vị.\n\n` +
    `📍 **Hex đề xuất** có opportunity score **${targetHex.opportunity_score}/100** ` +
    `— thuộc nhóm ${targetHex.opportunity_score >= 75 ? '🔴 cao' : targetHex.opportunity_score >= 50 ? '🟡 trung bình' : '🟢 thấp'} ` +
    `(ring H3: **${ringDist}** / ${maxRing}).\n\n` +
    `📊 **Cung–cầu:** Nhu cầu ${targetHex.demand_car} chuyến, nguồn cung ${targetHex.supply_car} tài xế ` +
    `→ chênh lệch **+${gap}** có lợi cho tài xế.\n\n` +
    `${isFamiliar ? `🗺️ **Vùng quen thuộc:** Tài xế đã có kinh nghiệm tại khu vực này, giúp tăng tỷ lệ chấp nhận chuyến.\n\n` : ''}` +
    `🌤️ **Thời tiết:** ${weatherLabel}.\n\n` +
    `⏱️ **ETA ước tính:** ~${eta_min} phút di chuyển từ vị trí hiện tại.\n\n` +
    `🏆 **Tổng điểm:** **${score}** — hex tốt nhất trong ring ${maxRing} quanh vị trí hiện tại.`
  );
}

// ─── Exported factory ─────────────────────────────────────────────────────────

function createGreedyAlgorithm(cfg: GreedyConfig): RecommendationAlgorithm {
  const { maxRing } = cfg;
  return {
    id: 'greedy-score',
    name: 'Greedy Score Maximizer',
    description:
      'Tham lam: chọn hex có composite score cao nhất trong bán kính ring H3 cho phép.',
    configSchema: [
      {
        type: 'slider',
        id: 'maxRing',
        label: 'Bán kính ring H3 (maxRing)',
        description:
          'Số ring H3 tối đa xung quanh driver để tìm hex đích. Ring 1 = 6 hex lân cận, Ring 3 ≈ 36 hex.',
        min: 1,
        max: 6,
        step: 1,
        defaultValue: 3,
      },
    ],
    config: { maxRing },
    withConfig: (newConfig) => createGreedyAlgorithm(parseConfig(newConfig)),
    getEligibleDrivers,
    getEligibleHexes: (driver, hexes) =>
      getEligibleHexes(driver, hexes, maxRing),
    buildRecommendations: (drivers, hexes) =>
      buildRecommendations(drivers, hexes, maxRing),
    buildReasonText: (rec) => buildReasonText(rec, maxRing),
  };
}

export const greedyScoreAlgorithm: RecommendationAlgorithm =
  createGreedyAlgorithm({ maxRing: 3 });
