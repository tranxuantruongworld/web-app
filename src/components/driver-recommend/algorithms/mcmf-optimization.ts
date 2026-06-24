import * as h3 from 'h3-js';
import type { DriverData, HexData } from '@/data/static-dataset';
import type {
  RecommendationAlgorithm,
  HexRecommendation,
  AlgorithmConfig,
} from './index';
import { useDriverStore } from '@/stores/driver-store';
import { getResolvedEta } from '../distance/eta-calculator';

// ─── Flow Network Graph Implementation ───────────────────────────────────────
class Edge {
  constructor(
    public to: number,
    public cap: number,
    public cost: number,
    public rev: number
  ) {}
  public flow: number = 0;
}

class MCMFGraph {
  public adj: Edge[][];
  constructor(public V: number) {
    this.adj = Array.from({ length: V }, () => []);
  }

  addEdge(from: number, to: number, cap: number, cost: number) {
    const fromAdj = this.adj[from];
    const toAdj = this.adj[to];
    if (!fromAdj || !toAdj) return;
    fromAdj.push(new Edge(to, cap, cost, toAdj.length));
    toAdj.push(new Edge(from, 0, -cost, fromAdj.length - 1));
  }

  solve(s: number, t: number) {
    let maxFlow = 0;
    let minCost = 0;

    while (true) {
      const dist = new Array(this.V).fill(Infinity);
      const parentEdge = new Array(this.V).fill(-1);
      const parentNode = new Array(this.V).fill(-1);
      const inQueue = new Array(this.V).fill(false);

      dist[s] = 0;
      const q: number[] = [s];
      inQueue[s] = true;

      while (q.length > 0) {
        const u = q.shift()!;
        inQueue[u] = false;

        const uAdj = this.adj[u];
        if (!uAdj) continue;

        for (let i = 0; i < uAdj.length; i++) {
          const e = uAdj[i];
          if (!e) continue;
          if (e.cap - e.flow > 0 && dist[e.to] > dist[u] + e.cost) {
            dist[e.to] = dist[u] + e.cost;
            parentNode[e.to] = u;
            parentEdge[e.to] = i;
            if (!inQueue[e.to]) {
              q.push(e.to);
              inQueue[e.to] = true;
            }
          }
        }
      }

      if (dist[t] === Infinity) break;

      let push = Infinity;
      let curr = t;
      while (curr !== s) {
        const p = parentNode[curr];
        const eIdx = parentEdge[curr];
        const pAdj = this.adj[p];
        if (!pAdj) break;
        const e = pAdj[eIdx];
        if (!e) break;
        push = Math.min(push, e.cap - e.flow);
        curr = p;
      }

      curr = t;
      while (curr !== s) {
        const p = parentNode[curr];
        const eIdx = parentEdge[curr];
        const pAdj = this.adj[p];
        if (!pAdj) break;
        const e = pAdj[eIdx];
        if (!e) break;

        const currAdj = this.adj[curr];
        if (!currAdj) break;
        const revE = currAdj[e.rev];
        if (!revE) break;

        e.flow += push;
        revE.flow -= push;
        curr = p;
      }

      maxFlow += push;
      const tDist = dist[t];
      if (tDist !== undefined) {
        minCost += push * tDist;
      }
    }
    return { flow: maxFlow, cost: minCost };
  }
}

// ─── Algorithm Configurations ───────────────────────────────────────────────
interface MCMFConfig {
  maxRing: number;
}

function parseConfig(config: AlgorithmConfig): MCMFConfig {
  return {
    maxRing: typeof config.maxRing === 'number' ? config.maxRing : 3,
  };
}

function getEligibleDrivers(drivers: DriverData[]): DriverData[] {
  return drivers.filter((d) => d.status === 'ONLINE' && d.l10m_order === 0);
}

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

// ─── Build MCMF Recommendations ─────────────────────────────────────────────
function buildRecommendations(
  drivers: DriverData[],
  hexes: HexData[],
  maxRing: number
): HexRecommendation[] {
  const eligibleDrivers = getEligibleDrivers(drivers);
  // Sử dụng tất cả các hex để đảm bảo mọi xe rảnh đều có cơ hội được điều phối
  const demandHexes = hexes;

  if (eligibleDrivers.length === 0 || demandHexes.length === 0) return [];

  // Khởi tạo đồ thị
  // S = 0, D1..Dn = 1..N, H1..Hm = N+1..N+M, T = N+M+1
  const N = eligibleDrivers.length;
  const M = demandHexes.length;
  const S = 0;
  const T = N + M + 1;
  const V = T + 1;

  const graph = new MCMFGraph(V);

  // Cạnh: Nguồn S -> Tài xế (Dung lượng 1, Chi phí 0)
  for (let i = 0; i < N; i++) {
    graph.addEdge(S, i + 1, 1, 0);
  }

  // Cạnh: Hex -> Đích T
  for (let j = 0; j < M; j++) {
    const hex = demandHexes[j];
    if (!hex) continue;
    const gap = hex.demand_car - hex.supply_car;
    // Capacity linh hoạt: Kể cả khi Gap <= 0, nếu Opportunity cao, vẫn cho phép nhận xe.
    // Ví dụ Opportunity = 80 -> có thể chứa thêm 3 xe. (Anti-herding: giới hạn tối đa vài xe mỗi ô)
    const capacity = Math.max(1, gap + Math.floor(hex.opportunity_score / 25));
    graph.addEdge(N + 1 + j, T, capacity, 0);
  }

  // Cạnh: Tài xế -> Hex (Dung lượng 1, Chi phí = Công thức)
  for (let i = 0; i < N; i++) {
    const driver = eligibleDrivers[i];
    if (!driver) continue;
    const reachable = new Set(h3.gridDisk(driver.current_hex, maxRing));

    for (let j = 0; j < M; j++) {
      const hex = demandHexes[j];
      if (!hex) continue;

      // Chỉ kết nối nếu hex nằm trong bán kính
      if (reachable.has(hex.hex_id) && driver.current_hex !== hex.hex_id) {
        const ringDist = h3.gridDistance(driver.current_hex, hex.hex_id);
        const familiarBonus = driver.familiar_hexes.includes(hex.hex_id)
          ? 15
          : 0;

        // Tính chi phí: Cộng thêm 200 để đảm bảo Cost luôn dương (tránh lỗi SPFA)
        // và phản ánh đúng độ chênh lệch tuyệt đối của điểm số.
        const cost =
          ringDist * 50 - hex.opportunity_score - familiarBonus + 200;

        graph.addEdge(i + 1, N + 1 + j, 1, cost);
      }
    }
  }

  // Chạy giải thuật
  graph.solve(S, T);

  // Trích xuất kết quả phân bổ (những cạnh có flow = 1 từ Tài xế -> Hex)
  const recommendations: HexRecommendation[] = [];

  for (let i = 0; i < N; i++) {
    const driverNode = i + 1;
    const adjList = graph.adj[driverNode];
    if (!adjList) continue;

    for (const edge of adjList) {
      if (!edge) continue;
      // Nếu cạnh trỏ tới Hex (to >= N+1) và có flow > 0 (được phân bổ)
      if (edge.to >= N + 1 && edge.to <= N + M && edge.flow > 0) {
        const hexIdx = edge.to - (N + 1);
        const targetHex = demandHexes[hexIdx];
        const driver = eligibleDrivers[i];
        if (!driver || !targetHex) continue;

        // Tính lại điểm số UI dựa trên logic cũ để hiển thị nhất quán
        const scoreUI = Math.round(
          targetHex.opportunity_score * 0.8 +
            (targetHex.demand_car - targetHex.supply_car) * 10
        );

        const { etaMethod, etaCache } = useDriverStore.getState();
        const eta_min = getResolvedEta(
          driver.driver_id,
          driver.coordinates,
          targetHex.hex_id,
          etaMethod,
          etaCache
        );

        recommendations.push({
          driver,
          targetHex,
          score: scoreUI,
          eta_min,
        });
      }
    }
  }

  return recommendations;
}

// ─── Reason Text ────────────────────────────────────────────────────────────
function buildReasonText(rec: HexRecommendation): string {
  const { driver, targetHex, eta_min } = rec;
  const gap = targetHex.demand_car - targetHex.supply_car;
  const ringDist = h3.gridDistance(driver.current_hex, targetHex.hex_id);

  return (
    `🌍 **Phân phối Tối Ưu Toàn Cục (MCMF Algorithm)**\n\n` +
    `Thay vì tự chọn điểm tốt nhất cho riêng mình, tài xế **${driver.name}** được Hệ thống Điều phối Toàn cục (Global Routing) chỉ định tới hex **${targetHex.hex_id}**.\n\n` +
    `⚖️ **Lý do chỉ định:**\n` +
    `* **Tránh dồn ứ (Anti-herding):** Hệ thống đã cân nhắc vị trí của tất cả tài xế khác trên bản đồ để đảm bảo ô này không bị quá tải xe.\n` +
    `* **Khớp cung cầu:** Ô này đang thiếu **${gap} xe**, và bạn là một mảnh ghép lý tưởng nhất để tối thiểu hóa tổng chi phí di chuyển của toàn đội xe.\n\n` +
    `📍 **Khoảng cách:** Cách ${ringDist} ring (ETA: ~${eta_min} phút).\n` +
    `🎯 **Điểm Cơ hội (Opportunity):** ${targetHex.opportunity_score}/100\n\n` +
    `💡 *Sự hy sinh nhỏ của cá nhân tạo ra doanh thu tối đa cho cả tập thể!*`
  );
}

// ─── Export Factory ─────────────────────────────────────────────────────────
function createMCMFAlgorithm(cfg: MCMFConfig): RecommendationAlgorithm {
  const { maxRing } = cfg;
  return {
    id: 'mcmf-optimization',
    name: 'Global Min-Cost Max-Flow',
    description:
      'Tối ưu hóa toàn cục toàn bản đồ: đảm bảo không dồn ứ, tổng quãng đường di chuyển của cả đội xe là nhỏ nhất.',
    configSchema: [
      {
        type: 'slider',
        id: 'maxRing',
        label: 'Bán kính tìm kiếm toàn cục (maxRing)',
        description:
          'Tăng bán kính giúp hệ thống có nhiều lựa chọn hoán đổi chéo tài xế hơn.',
        min: 1,
        max: 6,
        step: 1,
        defaultValue: 3,
      },
    ],
    config: { maxRing },
    withConfig: (newConfig) => createMCMFAlgorithm(parseConfig(newConfig)),
    getEligibleDrivers,
    getEligibleHexes: (driver, hexes) =>
      getEligibleHexes(driver, hexes, maxRing),
    buildRecommendations: (drivers, hexes) =>
      buildRecommendations(drivers, hexes, maxRing),
    buildReasonText: (rec) => buildReasonText(rec),
  };
}

export const mcmfAlgorithm: RecommendationAlgorithm = createMCMFAlgorithm({
  maxRing: 3,
});
