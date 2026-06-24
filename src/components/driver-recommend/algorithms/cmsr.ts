/**
 * Collective Mobile Sequential Recommendation (CMSR)
 * ──────────────────────────────────────────────────
 * Source: arXiv:1906.09372
 * "Collective Mobile Sequential Recommendation: A Recommender System for Multiple Taxicabs"
 *
 * This algorithm coordinates route recommendations for multiple taxicabs simultaneously.
 * Instead of independent recommendations, it models time-varying pick-up probabilities
 * based on a Poisson passenger arrival process and minimizes the sum of potential travel time (PTT)
 * using an efficient sequential evaluation approach (dynamic programming) and a greedy search.
 *
 * Configurable parameters:
 *   - maxRing: H3 search radius (1 - 6)
 *   - routeLength (L): Length of recommended route (1 - 4)
 *   - penalty: Idle cruising penalty in minutes (10 - 60)
 *   - lambdaScale: Coefficient scaling demand to passenger arrival rate (0.01 - 0.5)
 *   - maxCoordinatedDrivers (K): Maximum drivers to optimize collectively to prevent UI freeze (1 - 6)
 */

import * as h3 from 'h3-js';
import type { DriverData, HexData } from '@/data/static-dataset';
import type {
  RecommendationAlgorithm,
  HexRecommendation,
  AlgorithmConfig,
} from './index';
import { useDriverStore } from '@/stores/driver-store';
import { getResolvedEta, getHexToHexEta } from '../distance/eta-calculator';

// ─── Interfaces ──────────────────────────────────────────────────────────────

interface CMSRConfig extends Record<string, number | string> {
  maxRing: number;
  routeLength: number;
  penalty: number;
  lambdaScale: number;
  maxCoordinatedDrivers: number;
}

export interface CoordinatedHexRecommendation extends HexRecommendation {
  route?: string[];
}

interface Tuple {
  k: number; // driver index
  j: number; // step index in route (1-based, i.e., 1 to l_k)
  c: string; // hex ID
  t: number; // arrival time (cumulative minutes)
}

// ─── Helper Functions ─────────────────────────────────────────────────────────

function parseConfig(config: AlgorithmConfig): CMSRConfig {
  return {
    maxRing: typeof config.maxRing === 'number' ? config.maxRing : 3,
    routeLength:
      typeof config.routeLength === 'number' ? config.routeLength : 2,
    penalty: typeof config.penalty === 'number' ? config.penalty : 30,
    lambdaScale:
      typeof config.lambdaScale === 'number' ? config.lambdaScale : 0.1,
    maxCoordinatedDrivers:
      typeof config.maxCoordinatedDrivers === 'number'
        ? config.maxCoordinatedDrivers
        : 4,
  };
}

/**
 * Calculates travel time between two H3 hexagons in minutes.
 * Model: 3 mins per H3 ring + 2 mins base overhead (traffic, signals, etc.).
 */
function getTravelTime(hex1: string, hex2: string): number {
  const { etaMethod, etaCache } = useDriverStore.getState();
  return getHexToHexEta(hex1, hex2, etaMethod, etaCache);
}

// ─── Eligible Drivers ─────────────────────────────────────────────────────────

function getEligibleDrivers(drivers: DriverData[]): DriverData[] {
  // Only ONLINE drivers with no orders completed in the last 10 minutes are eligible
  return drivers.filter((d) => d.status === 'ONLINE' && d.l10m_order === 0);
}

// ─── Eligible Hexes ───────────────────────────────────────────────────────────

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

// ─── Sequential Evaluation (Algorithm 2) ──────────────────────────────────────

function evaluateRecommendation(
  routes: string[][],
  drivers: DriverData[],
  hexes: HexData[],
  penalty: number,
  lambdaScale: number
): number {
  const K = drivers.length;
  const l = new Array(K).fill(0); // Current lengths of route prefixes

  // Outcomes map: Key = outcome vector u "u_1,u_2,...,u_K", Value = { p: probability, s: cruising time }
  // u_k ranges from 1 to l_k + 1. u_k = l_k + 1 means driver k fails at all points and gets penalty.
  let outcomes = new Map<string, { p: number; s: number }>();

  // Initial state: u = (1, 1, ..., 1)
  const initialU = new Array(K).fill(1);
  outcomes.set(initialU.join(','), { p: 1, s: K * penalty });

  // Generate and sort arrival tuples (k, j, c, t)
  const tuples: Tuple[] = [];
  for (let k = 0; k < K; k++) {
    const route = routes[k]!;
    let currentT = 0;
    for (let j = 0; j < route.length; j++) {
      const c = route[j]!;
      const prevHex = j === 0 ? drivers[k]!.current_hex : route[j - 1]!;
      currentT += getTravelTime(prevHex, c);
      tuples.push({ k, j: j + 1, c, t: currentT });
    }
  }

  // Sort tuples primarily by t (ascending), secondarily by k (ascending)
  tuples.sort((a, b) => {
    if (Math.abs(a.t - b.t) < 1e-5) {
      return a.k - b.k;
    }
    return a.t - b.t;
  });

  // Build lookup maps for demand/supply
  const hexMap = new Map<string, HexData>();
  for (const h of hexes) {
    hexMap.set(h.hex_id, h);
  }

  // Passenger arrival rate lambda_c model: based on demand/supply gap and opportunity score
  function getLambda(hexId: string): number {
    const hex = hexMap.get(hexId);
    if (!hex) return 0.01;
    const gap = hex.demand_car - hex.supply_car;
    return Math.max(0.01, gap * lambdaScale + hex.opportunity_score * 0.002);
  }

  // P(c, delta) = 1 - e^(-lambda_c * delta)
  function getPickUpProbability(hexId: string, delta: number): number {
    const lambda = getLambda(hexId);
    return 1 - Math.exp(-lambda * delta);
  }

  // Process each tuple sequentially
  for (const tuple of tuples) {
    const { k, j, c, t } = tuple;
    const nextOutcomes = new Map<string, { p: number; s: number }>();

    for (const [uStr, val] of outcomes.entries()) {
      const u = uStr.split(',').map(Number);

      if (u[k] !== l[k] + 1) {
        // If driver k has already picked up a passenger earlier, adding this point has no effect on this outcome.
        nextOutcomes.set(uStr, val);
      } else {
        // Find the last visit time of c by other drivers under this outcome before t
        let last = 0;
        for (let otherK = 0; otherK < K; otherK++) {
          if (otherK === k) continue;

          const otherRoute = routes[otherK]!;
          const otherU = u[otherK]!;
          const limit = Math.min(l[otherK]!, otherU);

          let otherT = 0;
          for (let idx = 0; idx < limit; idx++) {
            const hId = otherRoute[idx]!;
            const prevH =
              idx === 0 ? drivers[otherK]!.current_hex : otherRoute[idx - 1]!;
            otherT += getTravelTime(prevH, hId);

            if (
              hId === c &&
              (otherT < t || (Math.abs(otherT - t) < 1e-5 && otherK < k))
            ) {
              if (otherT > last) {
                last = otherT;
              }
            }
          }
        }

        const delta = t - last;
        const pPick = getPickUpProbability(c, delta);

        const prevHex = j === 1 ? drivers[k]!.current_hex : routes[k]![j - 2]!;
        const travelTime = getTravelTime(prevHex, c);

        // Outcome u + i_k: driver k fails at c, so u_k becomes l_k + 2 (fails to next step)
        const uPlusIk = [...u];
        uPlusIk[k] = l[k] + 2;
        const uPlusIkStr = uPlusIk.join(',');

        const pFailVal = val.p * (1 - pPick);
        const sFailVal = val.s + travelTime;

        // Outcome u: driver k succeeds at c, so u_k remains l_k + 1 (ends successfully at c)
        const pSuccVal = val.p * pPick;
        const sSuccVal = val.s - penalty + travelTime;

        nextOutcomes.set(uPlusIkStr, { p: pFailVal, s: sFailVal });
        nextOutcomes.set(uStr, { p: pSuccVal, s: sSuccVal });
      }
    }

    outcomes = nextOutcomes;
    l[k] = l[k] + 1;
  }

  // Calculate the final expected travel time
  let totalPTT = 0;
  for (const val of outcomes.values()) {
    totalPTT += val.p * val.s;
  }

  return totalPTT;
}

// ─── Build Recommendations (Algorithm 3 Framework) ───────────────────────────

function buildRecommendations(
  drivers: DriverData[],
  hexes: HexData[],
  cfg: CMSRConfig
): HexRecommendation[] {
  const { maxRing, routeLength, penalty, lambdaScale, maxCoordinatedDrivers } =
    cfg;

  const eligibleDrivers = getEligibleDrivers(drivers);
  if (eligibleDrivers.length === 0) return [];

  // Sort by idle duration descending so we prioritize coordinating the longest idling drivers
  const sortedEligible = [...eligibleDrivers].sort(
    (a, b) => b.idle_duration - a.idle_duration
  );

  // Split into coordinated and individual drivers to keep computational complexity O((L+1)^K) low
  const coordinatedDrivers = sortedEligible.slice(0, maxCoordinatedDrivers);
  const individualDrivers = sortedEligible.slice(maxCoordinatedDrivers);

  const recommendations: HexRecommendation[] = [];

  // Helper to run greedy CMSR route search for a set of drivers
  function runCMSR(targetDrivers: DriverData[]): string[][] {
    const K = targetDrivers.length;
    const routes: string[][] = Array.from({ length: K }, () => []);

    // Cache eligible hexes for each target driver
    const driverEligibleHexes = targetDrivers.map((d) =>
      getEligibleHexes(d, hexes, maxRing)
    );

    // Greedy iteration loop
    while (true) {
      let minVal = Infinity;
      let bestCandidate: { k: number; hexId: string } | null = null;

      for (let k = 0; k < K; k++) {
        if (routes[k]!.length < routeLength) {
          const candidates = driverEligibleHexes[k]!;
          for (const hex of candidates) {
            // Avoid duplicate hexes in the same route
            if (!routes[k]!.includes(hex.hex_id)) {
              const candidateRoutes = routes.map((r, idx) =>
                idx === k ? [...r, hex.hex_id] : r
              );

              const val = evaluateRecommendation(
                candidateRoutes,
                targetDrivers,
                hexes,
                penalty,
                lambdaScale
              );

              if (val < minVal) {
                minVal = val;
                bestCandidate = { k, hexId: hex.hex_id };
              }
            }
          }
        }
      }

      if (bestCandidate) {
        routes[bestCandidate.k]!.push(bestCandidate.hexId);
      } else {
        break; // Stop if no candidate can be appended
      }
    }

    return routes;
  }

  // 1. Run collective coordination for coordinated drivers
  if (coordinatedDrivers.length > 0) {
    const coordinatedRoutes = runCMSR(coordinatedDrivers);
    for (let k = 0; k < coordinatedDrivers.length; k++) {
      const driver = coordinatedDrivers[k]!;
      const route = coordinatedRoutes[k]!;
      if (route.length > 0) {
        const targetHexId = route[0]!;
        const targetHex = hexes.find((h) => h.hex_id === targetHexId)!;
        const ringDist = h3.gridDistance(driver.current_hex, targetHexId);
        const familiarBonus = driver.familiar_hexes.includes(targetHexId)
          ? 15
          : 0;

        // Compute composite score for UI list sorting
        const baseScore =
          targetHex.opportunity_score * 0.7 +
          (targetHex.demand_car - targetHex.supply_car) * 0.5;
        const score = Math.max(
          1,
          Math.round(baseScore + familiarBonus - ringDist * 3)
        );

        const { etaMethod, etaCache } = useDriverStore.getState();
        const eta_min = getResolvedEta(
          driver.driver_id,
          driver.coordinates,
          targetHexId,
          etaMethod,
          etaCache
        );

        recommendations.push({
          driver,
          targetHex,
          score,
          eta_min,
          // Custom field attached for buildReasonText
          route,
        } as CoordinatedHexRecommendation);
      }
    }
  }

  // 2. Run CMSR individually (K = 1) for remaining eligible drivers
  for (const driver of individualDrivers) {
    const route = runCMSR([driver])[0]!;
    if (route.length > 0) {
      const targetHexId = route[0]!;
      const targetHex = hexes.find((h) => h.hex_id === targetHexId)!;
      const ringDist = h3.gridDistance(driver.current_hex, targetHexId);
      const familiarBonus = driver.familiar_hexes.includes(targetHexId)
        ? 15
        : 0;

      const baseScore =
        targetHex.opportunity_score * 0.7 +
        (targetHex.demand_car - targetHex.supply_car) * 0.5;
      const score = Math.max(
        1,
        Math.round(baseScore + familiarBonus - ringDist * 3)
      );

      const { etaMethod, etaCache } = useDriverStore.getState();
      const eta_min = getResolvedEta(
        driver.driver_id,
        driver.coordinates,
        targetHexId,
        etaMethod,
        etaCache
      );

      recommendations.push({
        driver,
        targetHex,
        score,
        eta_min,
        route,
      } as CoordinatedHexRecommendation);
    }
  }

  return recommendations;
}

// ─── Reason Text Builder ──────────────────────────────────────────────────────

function buildReasonText(rec: HexRecommendation, cfg: CMSRConfig): string {
  const { driver, targetHex, eta_min } = rec;
  const route: string[] = (rec as CoordinatedHexRecommendation).route || [
    targetHex.hex_id,
  ];
  const ringDist = h3.gridDistance(driver.current_hex, targetHex.hex_id);
  const isCoordinated = cfg.maxCoordinatedDrivers > 1;

  const routeString = route.join(' ➔ ');
  const gap = targetHex.demand_car - targetHex.supply_car;

  return (
    `🗺️ **Đề xuất Tuyến đường Đa tác nhân (CMSR Algorithm)**\n\n` +
    `Thuật toán CMSR (arXiv:1906.09372) đã tối ưu hóa tuyến đường cho tài xế **${driver.name}** bằng cách điều phối cùng lúc với các tài xế trực tuyến khác.\n\n` +
    `📍 **Tuyến đường khuyến nghị:**\n` +
    `**${routeString}** (Độ dài tuyến: **${route.length}** chặng)\n\n` +
    `⏱️ **ETA chặng đầu:** ~${eta_min} phút di chuyển (cách ${ringDist} ring H3).\n\n` +
    `📈 **Phân tích Cơ hội tại Đích đến:**\n` +
    `* Chênh lệch Cung - Cầu: **${gap > 0 ? '+' : ''}${gap}** (Cầu: ${targetHex.demand_car} chuyến, Cung: ${targetHex.supply_car} xe).\n` +
    `* Điểm Cơ hội (Opportunity Score): **${targetHex.opportunity_score}/100**.\n\n` +
    `⚖️ **Cơ chế Điều phối Đa tác nhân:**\n` +
    `* **Tránh xung đột chéo (Anti-overlap):** Khác với thuật toán tham lam đơn lẻ, CMSR sử dụng quá trình Poisson để mô phỏng xác suất đón khách giảm dần theo thời gian nếu có nhiều tài xế cùng hướng về một ô.\n` +
    `* **Tối thiểu hóa Thời gian trống (Cruising Time):** Đảm bảo tổng thời gian di chuyển tìm khách của toàn bộ đội xe là nhỏ nhất.\n\n` +
    `💡 *Được tối ưu ${isCoordinated ? 'đồng thời cùng các tài xế lân cận' : 'đơn lẻ bằng mô hình Poisson'} để tối ưu hóa xác suất đón khách chặng tiếp theo!*`
  );
}

// ─── Algorithm Export Factory ─────────────────────────────────────────────────

function createCMSRAlgorithm(cfg: CMSRConfig): RecommendationAlgorithm {
  return {
    id: 'cmsr',
    name: 'CMSR Coordinated Router',
    description:
      'Tối ưu tuyến đường tuần tự đa tác nhân (arXiv:1906.09372): giảm chồng chéo, tối thiểu tổng thời gian trống qua mô hình Poisson.',
    configSchema: [
      {
        type: 'slider',
        id: 'maxRing',
        label: 'Bán kính H3 (maxRing)',
        description: 'Phạm vi tìm kiếm hex đích xung quanh vị trí tài xế.',
        min: 1,
        max: 6,
        step: 1,
        defaultValue: 3,
      },
      {
        type: 'slider',
        id: 'routeLength',
        label: 'Độ dài tuyến (L)',
        description: 'Số chặng trong tuyến đường đề xuất cho mỗi tài xế.',
        min: 1,
        max: 4,
        step: 1,
        defaultValue: 2,
      },
      {
        type: 'slider',
        id: 'penalty',
        label: 'Phạt thời gian trống (Penalty)',
        description:
          'Chi phí thời gian phạt (phút) nếu không đón được khách suốt tuyến.',
        min: 10,
        max: 60,
        step: 5,
        defaultValue: 30,
      },
      {
        type: 'slider',
        id: 'lambdaScale',
        label: 'Hệ số nhu cầu (lambdaScale)',
        description:
          'Tỷ lệ quy đổi chênh lệch cung cầu sang tần suất khách đến.',
        min: 0.01,
        max: 0.5,
        step: 0.01,
        defaultValue: 0.1,
      },
      {
        type: 'slider',
        id: 'maxCoordinatedDrivers',
        label: 'Số tài xế điều phối tối đa',
        description:
          'Số lượng tài xế rảnh được tối ưu hóa đồng thời cùng nhau.',
        min: 1,
        max: 6,
        step: 1,
        defaultValue: 4,
      },
    ],
    config: cfg,
    withConfig: (newConfig) => createCMSRAlgorithm(parseConfig(newConfig)),
    getEligibleDrivers,
    getEligibleHexes: (driver, hexes) =>
      getEligibleHexes(driver, hexes, cfg.maxRing),
    buildRecommendations: (drivers, hexes) =>
      buildRecommendations(drivers, hexes, cfg),
    buildReasonText: (rec) => buildReasonText(rec, cfg),
  };
}

export const cmsrAlgorithm = createCMSRAlgorithm({
  maxRing: 3,
  routeLength: 2,
  penalty: 30,
  lambdaScale: 0.1,
  maxCoordinatedDrivers: 4,
});
