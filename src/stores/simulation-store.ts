import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import * as h3 from 'h3-js';
import { generateMockDataset } from '@/data/static-dataset';
import type { HexData } from '@/data/static-dataset';
import { ALGORITHM_REGISTRY } from '@/components/driver-recommend/algorithms/registry';
import type { CoordinatedHexRecommendation } from '@/components/driver-recommend/algorithms/cmsr';
import {
  ORDER_GENERATOR_REGISTRY,
  DEFAULT_ORDER_GENERATOR_ID,
} from '@/components/driver-recommend/simulation/algorithms/order-generator/registry';
import {
  haversineDistance,
  interpolateCoordinate,
  seededRandom,
} from '@/components/driver-recommend/simulation/utils';

// ─── Interfaces ──────────────────────────────────────────────────────────────

export interface SimDriver {
  driver_id: string;
  name: string;
  vehicle_type: 'car' | 'bike';
  coordinates: [number, number]; // [lng, lat]
  current_hex: string;
  idle_duration: number; // số tick rảnh liên tiếp
  familiar_hexes: string[];
  status: 'ONLINE' | 'OFFLINE' | 'IN_TRIP';
  l10m_order: number; // số đơn hoàn thành trong 10 phút qua

  // Trạng thái mô phỏng động
  active_order_id?: string;
  active_rec_hex_id?: string;
  passenger_picked_up?: boolean;
  cumulative_orders: number;
  cumulative_revenue: number;
  route?: string[];
  is_drifting?: boolean;

  // Thuộc tính phân nhóm và theo dõi chỉ số thử nghiệm A/B
  cohort?: 'CONTROL' | 'TREATMENT'; // Phân nhóm thử nghiệm
  total_idle_ticks?: number; // Tổng số tick đứng rảnh
  total_cruising_ticks?: number; // Tổng số tick di chuyển tìm khách (cruise)
  total_distance_km?: number; // Tổng quãng đường di chuyển (km)
}

export interface SimOrder {
  order_id: string;
  origin_hex: string;
  origin_coords: [number, number]; // [lng, lat]
  dest_hex: string;
  dest_coords: [number, number]; // [lng, lat]
  status: 'PENDING' | 'ACCEPTED' | 'PICKED_UP' | 'COMPLETED' | 'CANCELLED';
  fare: number;
  created_tick: number;
  assigned_driver_id?: string;
}

export interface CohortMetrics {
  avgRevenue: number;
  totalRevenue: number;
  avgOrdersCompleted: number;
  totalOrdersCompleted: number;
  avgIdleTicks: number;
  avgCruisingTicks: number;
  avgDistanceKm: number;
  driverCount: number;
}

export interface ABTestSummary {
  control: CohortMetrics;
  treatment: CohortMetrics;
  ticksRun: number;
}

export interface SimulationConfig {
  orderRate: number; // Tần suất sinh đơn hàng (1 - 10)
  complianceRate: number; // Tỷ lệ tuân thủ gợi ý (0 - 1)
  carSpeedKmPerTick: number; // Vận tốc xe hơi (km/tick)
  bikeSpeedKmPerTick: number; // Vận tốc xe máy (km/tick)
  controlDriftProbability: number; // Tỷ lệ trôi ngẫu nhiên nhóm Control (0 - 1)
  maxDispatchRadiusKm: number; // Bán kính gọi xe tối đa (km)
  orderTimeoutTicks: number; // Thời gian chờ tối đa trước khi hủy đơn (tick)
  baseFare: number; // Giá mở cửa (VND)
  farePerKm: number; // Giá cước mỗi km (VND)
}

export type PresetName = 'normal' | 'rush_hour_rain' | 'weekend_night';

export const SIMULATION_PRESETS: Record<PresetName, SimulationConfig> = {
  normal: {
    orderRate: 3.0,
    complianceRate: 0.8,
    carSpeedKmPerTick: 0.5,
    bikeSpeedKmPerTick: 0.25,
    controlDriftProbability: 0.15,
    maxDispatchRadiusKm: 5.0,
    orderTimeoutTicks: 10,
    baseFare: 20000,
    farePerKm: 12000,
  },
  rush_hour_rain: {
    orderRate: 6.0,
    complianceRate: 0.9,
    carSpeedKmPerTick: 0.3, // kẹt xe di chuyển chậm
    bikeSpeedKmPerTick: 0.15,
    controlDriftProbability: 0.05, // ít trôi tự do, đứng chờ
    maxDispatchRadiusKm: 3.0, // thu hẹp bán kính điều phối vì quá đông
    orderTimeoutTicks: 6, // khách hàng hủy nhanh hơn
    baseFare: 30000, // surge price
    farePerKm: 18000,
  },
  weekend_night: {
    orderRate: 4.5,
    complianceRate: 0.7,
    carSpeedKmPerTick: 0.7, // đường vắng di chuyển nhanh
    bikeSpeedKmPerTick: 0.35,
    controlDriftProbability: 0.25, // tài xế trôi ngẫu nhiên nhiều hơn
    maxDispatchRadiusKm: 6.0,
    orderTimeoutTicks: 12,
    baseFare: 25000,
    farePerKm: 14000,
  },
};

interface SimulationState {
  isRunning: boolean;
  isABTestMode: boolean;
  drivers: SimDriver[];
  hexes: HexData[];
  orders: SimOrder[];
  history: {
    tick: number;
    totalRevenue: number;
    activeDrivers: number;
    completedOrders: number;
    pendingOrders: number;
  }[];
  currentTick: number;
  totalRevenue: number;
  totalOrdersGenerated: number;
  totalOrdersCompleted: number;
  totalOrdersCancelled: number;
  weather: 'sunny' | 'light_rain' | 'heavy_rain';
  repositionAlgorithmId: string;
  dispatchAlgorithmId: string;
  orderGeneratorId: string;
  abTestSummary: ABTestSummary | null;
  randomSeed: number;
  config: SimulationConfig;
  activePreset: PresetName;
  selectedDriverId: string | null;
}

interface SimulationActions {
  initSimulation: () => void;
  startSimulation: () => void;
  pauseSimulation: () => void;
  toggleABTestMode: () => void;
  setWeather: (weather: 'sunny' | 'light_rain' | 'heavy_rain') => void;
  setRepositionAlgorithm: (id: string) => void;
  setDispatchAlgorithm: (id: string) => void;
  setOrderGenerator: (id: string) => void;
  performStep: () => void;
  runABTestSimulation: (ticks?: number) => void;
  updateConfig: (updater: Partial<SimulationConfig>) => void;
  loadPreset: (name: PresetName) => void;
  setSelectedDriverId: (id: string | null) => void;
}

type SimulationStore = SimulationState & SimulationActions;

// ─── Helper initialization ───────────────────────────────────────────────────

function initDataset() {
  const mock = generateMockDataset();
  const drivers: SimDriver[] = mock.drivers.map((d) => ({
    driver_id: d.driver_id,
    name: d.name,
    vehicle_type: d.vehicle_type,
    coordinates: d.coordinates as [number, number],
    current_hex: d.current_hex,
    idle_duration: d.idle_duration,
    familiar_hexes: d.familiar_hexes,
    status: d.status,
    l10m_order: d.l10m_order,
    cumulative_orders: 0,
    cumulative_revenue: 0,
    total_idle_ticks: 0,
    total_cruising_ticks: 0,
    total_distance_km: 0,
    cohort: 'CONTROL',
  }));
  return { hexes: mock.hexes, drivers };
}

function computeABTestSummary(
  drivers: SimDriver[],
  ticksRun: number
): ABTestSummary {
  const initMetrics = (cohortDrivers: SimDriver[]): CohortMetrics => {
    const count = cohortDrivers.length;
    if (count === 0) {
      return {
        avgRevenue: 0,
        totalRevenue: 0,
        avgOrdersCompleted: 0,
        totalOrdersCompleted: 0,
        avgIdleTicks: 0,
        avgCruisingTicks: 0,
        avgDistanceKm: 0,
        driverCount: 0,
      };
    }
    const totalRevenue = cohortDrivers.reduce(
      (sum, d) => sum + d.cumulative_revenue,
      0
    );
    const totalOrdersCompleted = cohortDrivers.reduce(
      (sum, d) => sum + d.cumulative_orders,
      0
    );
    const totalIdleTicks = cohortDrivers.reduce(
      (sum, d) => sum + (d.total_idle_ticks || 0),
      0
    );
    const totalCruisingTicks = cohortDrivers.reduce(
      (sum, d) => sum + (d.total_cruising_ticks || 0),
      0
    );
    const totalDistance = cohortDrivers.reduce(
      (sum, d) => sum + (d.total_distance_km || 0),
      0
    );

    return {
      avgRevenue: totalRevenue / count,
      totalRevenue,
      avgOrdersCompleted: totalOrdersCompleted / count,
      totalOrdersCompleted,
      avgIdleTicks: totalIdleTicks / count,
      avgCruisingTicks: totalCruisingTicks / count,
      avgDistanceKm: totalDistance / count,
      driverCount: count,
    };
  };

  const controlDrivers = drivers.filter((d) => d.cohort === 'CONTROL');
  const treatmentDrivers = drivers.filter((d) => d.cohort === 'TREATMENT');

  return {
    control: initMetrics(controlDrivers),
    treatment: initMetrics(treatmentDrivers),
    ticksRun,
  };
}

// ─── Perform Simulation Step ──────────────────────────────────────────────────

function performSimulationStep(state: SimulationStore) {
  state.currentTick += 1;
  const tick = state.currentTick;
  const cfg = state.config as SimulationConfig;

  // 1. Sinh đơn hàng ngẫu nhiên thông qua thuật toán sinh đơn độc lập
  const generator =
    ORDER_GENERATOR_REGISTRY.find((g) => g.id === state.orderGeneratorId) ||
    ORDER_GENERATOR_REGISTRY[0];
  if (generator) {
    const { orders: newOrders, updatedRandomSeed } = generator.generateOrders({
      currentTick: tick,
      config: cfg,
      totalOrdersGenerated: state.totalOrdersGenerated,
      hexes: state.hexes,
      weather: state.weather,
      randomSeed: state.randomSeed,
    });
    state.orders.push(...newOrders);
    state.totalOrdersGenerated += newOrders.length;
    state.randomSeed = updatedRandomSeed;
  }

  // 2. Tự động điều phối đơn hàng (Batch Greedy Dispatch)
  const pendingOrders = state.orders.filter(
    (o: SimOrder) => o.status === 'PENDING'
  );
  const onlineDrivers = state.drivers.filter(
    (d: SimDriver) => d.status === 'ONLINE' && !d.active_order_id
  );

  pendingOrders.forEach((order: SimOrder) => {
    let closestDriver: SimDriver | null = null;
    let minDistance = Infinity;

    onlineDrivers.forEach((driver: SimDriver) => {
      if (driver.active_order_id) return;
      const distance = haversineDistance(
        driver.coordinates,
        order.origin_coords
      );
      if (distance < minDistance && distance <= cfg.maxDispatchRadiusKm) {
        minDistance = distance;
        closestDriver = driver;
      }
    });

    if (closestDriver) {
      const driver = closestDriver as SimDriver;
      order.status = 'ACCEPTED';
      order.assigned_driver_id = driver.driver_id;

      driver.status = 'IN_TRIP';
      driver.active_order_id = order.order_id;
      driver.passenger_picked_up = false;
      driver.active_rec_hex_id = undefined;
      driver.route = undefined;
      driver.is_drifting = false;

      const index = onlineDrivers.indexOf(driver);
      if (index > -1) {
        onlineDrivers.splice(index, 1);
      }
    } else {
      // Hủy đơn hàng nếu hết hạn chờ
      if (tick - order.created_tick > cfg.orderTimeoutTicks) {
        order.status = 'CANCELLED';
        state.totalOrdersCancelled += 1;
      }
    }
  });

  // 3. Cập nhật gợi ý định vị (Reposition Recommendations)
  const algo =
    ALGORITHM_REGISTRY.find((a) => a.id === state.repositionAlgorithmId) ||
    ALGORITHM_REGISTRY[0];
  if (algo) {
    const driversToRecommend = state.drivers.filter((d: SimDriver) => {
      const isEligible =
        d.status === 'ONLINE' && !d.active_order_id && !d.active_rec_hex_id;
      if (!isEligible) return false;
      if (state.isABTestMode) {
        return d.cohort === 'TREATMENT';
      }
      return true;
    });

    if (driversToRecommend.length > 0) {
      const recs = algo.buildRecommendations(driversToRecommend, state.hexes);
      recs.forEach((rec) => {
        const driver = state.drivers.find(
          (d: SimDriver) => d.driver_id === rec.driver.driver_id
        );
        if (driver) {
          // Áp dụng tỷ lệ tuân thủ gợi ý
          if (seededRandom(state) < cfg.complianceRate) {
            driver.active_rec_hex_id = rec.targetHex.hex_id;
            driver.route = (rec as CoordinatedHexRecommendation).route || [
              rec.targetHex.hex_id,
            ];
            driver.is_drifting = false;
          }
        }
      });
    }
  }

  // 4. Di chuyển tài xế & Thực hiện logic trạng thái
  state.drivers.forEach((driver: SimDriver) => {
    const speed =
      driver.vehicle_type === 'car'
        ? cfg.carSpeedKmPerTick
        : cfg.bikeSpeedKmPerTick;

    if (driver.status === 'IN_TRIP') {
      const order = driver.active_order_id
        ? state.orders.find(
            (o: SimOrder) => o.order_id === driver.active_order_id
          )
        : null;

      if (!driver.active_order_id || !order) {
        driver.status = 'ONLINE';
        driver.active_order_id = undefined;
        driver.passenger_picked_up = false;
        driver.active_rec_hex_id = undefined;
        driver.route = undefined;
        driver.is_drifting = false;
        return;
      }

      if (!driver.passenger_picked_up) {
        const { coords, arrived, distanceTravelledKm } = interpolateCoordinate(
          driver.coordinates,
          order.origin_coords,
          speed
        );
        driver.coordinates = coords;
        driver.total_distance_km =
          (driver.total_distance_km || 0) + distanceTravelledKm;

        if (arrived) {
          driver.passenger_picked_up = true;
          order.status = 'PICKED_UP';
          driver.current_hex = order.origin_hex;
        }
      } else {
        const { coords, arrived, distanceTravelledKm } = interpolateCoordinate(
          driver.coordinates,
          order.dest_coords,
          speed
        );
        driver.coordinates = coords;
        driver.total_distance_km =
          (driver.total_distance_km || 0) + distanceTravelledKm;

        if (arrived) {
          order.status = 'COMPLETED';
          driver.status = 'ONLINE';
          driver.active_order_id = undefined;
          driver.passenger_picked_up = false;
          driver.cumulative_orders += 1;
          driver.cumulative_revenue += order.fare;
          driver.l10m_order += 1;
          driver.idle_duration = 0;
          driver.current_hex = order.dest_hex;

          state.totalOrdersCompleted += 1;
          state.totalRevenue += order.fare;
        }
      }
    } else if (driver.status === 'ONLINE') {
      if (driver.active_rec_hex_id) {
        const nextHexId =
          driver.route && driver.route.length > 0
            ? driver.route[0]!
            : driver.active_rec_hex_id;
        const [hLat, hLng] = h3.cellToLatLng(nextHexId);

        const { coords, arrived, distanceTravelledKm } = interpolateCoordinate(
          driver.coordinates,
          [hLng, hLat],
          speed
        );
        driver.coordinates = coords;
        driver.total_distance_km =
          (driver.total_distance_km || 0) + distanceTravelledKm;

        if (driver.is_drifting) {
          driver.total_idle_ticks = (driver.total_idle_ticks || 0) + 1;
        } else {
          driver.total_cruising_ticks = (driver.total_cruising_ticks || 0) + 1;
        }

        if (arrived) {
          driver.current_hex = nextHexId;
          if (driver.route && driver.route.length > 0) {
            driver.route.shift();
          }
          if (!driver.route || driver.route.length === 0) {
            driver.active_rec_hex_id = undefined;
            driver.route = undefined;
            driver.is_drifting = false;
          }
        }
      } else {
        driver.total_idle_ticks = (driver.total_idle_ticks || 0) + 1;
        driver.idle_duration += 1;

        // Control drift behavior
        const isControl = !state.isABTestMode || driver.cohort === 'CONTROL';
        if (isControl && seededRandom(state) < cfg.controlDriftProbability) {
          const activeHexIds = new Set(state.hexes.map((h) => h.hex_id));
          const neighbors = h3
            .gridDisk(driver.current_hex, 1)
            .filter((h) => h !== driver.current_hex && activeHexIds.has(h));
          if (neighbors.length > 0) {
            const randomNeighbor =
              neighbors[Math.floor(seededRandom(state) * neighbors.length)]!;
            driver.active_rec_hex_id = randomNeighbor;
            driver.route = [randomNeighbor];
            driver.is_drifting = true;
          }
        }
      }
    }
  });

  // 5. Cập nhật lịch sử metrics
  state.history.push({
    tick,
    totalRevenue: state.totalRevenue,
    activeDrivers: state.drivers.filter(
      (d: SimDriver) => d.status === 'IN_TRIP'
    ).length,
    completedOrders: state.totalOrdersCompleted,
    pendingOrders: state.orders.filter((o: SimOrder) => o.status === 'PENDING')
      .length,
  });

  if (state.history.length > 100) {
    state.history.shift();
  }
}

// ─── Zustand Store Creation ──────────────────────────────────────────────────

export const useSimulationStore = create<SimulationStore>()(
  devtools(
    immer((set) => ({
      // State
      isRunning: false,
      isABTestMode: true,
      drivers: [],
      hexes: [],
      orders: [],
      history: [],
      currentTick: 0,
      totalRevenue: 0,
      totalOrdersGenerated: 0,
      totalOrdersCompleted: 0,
      totalOrdersCancelled: 0,
      weather: 'sunny',
      repositionAlgorithmId: 'cmsr',
      dispatchAlgorithmId: 'batch-greedy',
      orderGeneratorId: DEFAULT_ORDER_GENERATOR_ID,
      abTestSummary: null,
      randomSeed: 42,
      config: { ...SIMULATION_PRESETS.normal },
      activePreset: 'normal',
      selectedDriverId: null,

      // Actions
      initSimulation: () =>
        set(
          (state) => {
            state.isRunning = false;
            const fresh = initDataset();
            state.hexes = fresh.hexes;
            state.drivers = fresh.drivers;

            state.drivers.forEach((driver, idx) => {
              const cohort = idx % 2 === 0 ? 'CONTROL' : 'TREATMENT';
              driver.cohort = cohort;
              driver.name = `${cohort === 'CONTROL' ? 'Ctrl' : 'Trmt'} - ${driver.name.replace(/^(Ctrl|Trmt) - /, '')}`;
              driver.status = 'ONLINE';
            });

            state.orders = [];
            state.history = [];
            state.currentTick = 0;
            state.totalRevenue = 0;
            state.totalOrdersGenerated = 0;
            state.totalOrdersCompleted = 0;
            state.totalOrdersCancelled = 0;
            state.abTestSummary = null;
            state.randomSeed = 42;
            state.selectedDriverId = null;
          },
          undefined,
          'initSimulation'
        ),

      startSimulation: () =>
        set(
          (state) => {
            state.isRunning = true;
          },
          undefined,
          'startSimulation'
        ),

      pauseSimulation: () =>
        set(
          (state) => {
            state.isRunning = false;
          },
          undefined,
          'pauseSimulation'
        ),

      toggleABTestMode: () =>
        set(
          (state) => {
            state.isABTestMode = !state.isABTestMode;
            state.drivers.forEach((driver, idx) => {
              const cohort = state.isABTestMode
                ? idx % 2 === 0
                  ? 'CONTROL'
                  : 'TREATMENT'
                : 'CONTROL';
              driver.cohort = cohort;
              const cleanName = driver.name.replace(/^(Ctrl|Trmt) - /, '');
              driver.name = state.isABTestMode
                ? `${cohort === 'CONTROL' ? 'Ctrl' : 'Trmt'} - ${cleanName}`
                : cleanName;
            });
            state.abTestSummary = null;
          },
          undefined,
          'toggleABTestMode'
        ),

      setWeather: (weather) =>
        set(
          (state) => {
            state.weather = weather;
            state.hexes.forEach((hex) => {
              hex.weather = weather;
            });
          },
          undefined,
          'setWeather'
        ),

      setRepositionAlgorithm: (id) =>
        set(
          (state) => {
            state.repositionAlgorithmId = id;
          },
          undefined,
          'setRepositionAlgorithm'
        ),

      setDispatchAlgorithm: (id) =>
        set(
          (state) => {
            state.dispatchAlgorithmId = id;
          },
          undefined,
          'setDispatchAlgorithm'
        ),

      setOrderGenerator: (id) =>
        set(
          (state) => {
            state.orderGeneratorId = id;
          },
          undefined,
          'setOrderGenerator'
        ),

      performStep: () =>
        set(
          (state) => {
            performSimulationStep(state);
            if (state.isABTestMode) {
              state.abTestSummary = computeABTestSummary(
                state.drivers,
                state.currentTick
              );
            }
          },
          undefined,
          'performStep'
        ),

      runABTestSimulation: (ticks = 60) =>
        set(
          (state) => {
            state.isRunning = false;
            state.isABTestMode = true;

            const freshData = initDataset();
            state.hexes = freshData.hexes;
            state.drivers = freshData.drivers;

            state.drivers.forEach((driver, idx) => {
              const cohort = idx % 2 === 0 ? 'CONTROL' : 'TREATMENT';
              driver.cohort = cohort;
              driver.name = `${cohort === 'CONTROL' ? 'Ctrl' : 'Trmt'} - ${driver.name}`;
              driver.cumulative_orders = 0;
              driver.cumulative_revenue = 0;
              driver.idle_duration = 0;
              driver.status = 'ONLINE';
              driver.total_idle_ticks = 0;
              driver.total_cruising_ticks = 0;
              driver.total_distance_km = 0;
            });

            state.orders = [];
            state.history = [];
            state.currentTick = 0;
            state.totalRevenue = 0;
            state.totalOrdersGenerated = 0;
            state.totalOrdersCompleted = 0;
            state.totalOrdersCancelled = 0;
            state.weather = 'sunny';
            state.repositionAlgorithmId = 'cmsr';
            state.dispatchAlgorithmId = 'batch-greedy';
            state.orderGeneratorId = DEFAULT_ORDER_GENERATOR_ID;
            state.randomSeed = 42;
            state.selectedDriverId = null;

            // Khi chạy nhanh A/B Test, thiết lập cấu hình tải trọng cao để kiểm nghiệm thuật toán rõ rệt
            state.config.orderRate = 5.0;

            for (let t = 0; t < ticks; t++) {
              performSimulationStep(state);
            }

            state.abTestSummary = computeABTestSummary(state.drivers, ticks);
          },
          undefined,
          'runABTestSimulation'
        ),

      updateConfig: (updater) =>
        set(
          (state) => {
            state.config = { ...state.config, ...updater };
          },
          undefined,
          'updateConfig'
        ),

      loadPreset: (name) =>
        set(
          (state) => {
            state.config = { ...SIMULATION_PRESETS[name] };
            state.activePreset = name;
            // Đồng bộ lại thời tiết mặc định của kịch bản
            if (name === 'rush_hour_rain') {
              state.weather = 'heavy_rain';
              state.hexes.forEach((hex) => {
                hex.weather = 'heavy_rain';
              });
            } else {
              state.weather = 'sunny';
              state.hexes.forEach((hex) => {
                hex.weather = 'sunny';
              });
            }
          },
          undefined,
          'loadPreset'
        ),

      setSelectedDriverId: (id) =>
        set(
          (state) => {
            state.selectedDriverId = id;
          },
          undefined,
          'setSelectedDriverId'
        ),
    }))
  )
);
